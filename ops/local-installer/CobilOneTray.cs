using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace CobilOneLauncher {
  public sealed class TrayHelper : IDisposable {
    private readonly NotifyIcon notify;
    private readonly int port;

    public TrayHelper(Icon icon, int port, Action onOpen, Action onExit) {
      this.port = port;
      ContextMenuStrip menu = new ContextMenuStrip();
      ToolStripMenuItem openItem = new ToolStripMenuItem("코빌원 창 열기");
      openItem.Font = new Font(openItem.Font, FontStyle.Bold);
      openItem.Click += delegate { onOpen(); };

      ToolStripMenuItem copyItem = new ToolStripMenuItem("사내 접속 주소 복사");
      copyItem.Click += delegate { CopyLanUrl(); };

      ToolStripMenuItem exitItem = new ToolStripMenuItem("완전 종료 (서버·DB 중지)");
      exitItem.Click += delegate { onExit(); };

      menu.Items.Add(openItem);
      menu.Items.Add(copyItem);
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add(exitItem);

      notify = new NotifyIcon();
      notify.Icon = icon ?? SystemIcons.Application;
      notify.Text = "코빌원 (COBIL-ONE) - 백그라운드 실행 중";
      notify.ContextMenuStrip = menu;
      notify.DoubleClick += delegate { onOpen(); };
      notify.Visible = true;
    }

    public void ShowTip(string title, string text) {
      try { notify.ShowBalloonTip(3000, title, text, ToolTipIcon.Info); } catch {}
    }

    private void CopyLanUrl() {
      string url = "http://" + SelectPrimaryLanIp() + ":" + port;
      try { Clipboard.SetText(url); } catch {}
      ShowTip("사내 접속 주소 복사됨", url + "\n같은 사내 네트워크 PC의 브라우저에 붙여넣어 접속하세요.");
    }

    private static string SelectPrimaryLanIp() {
      string best = "127.0.0.1";
      int bestScore = 0;
      try {
        foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces()) {
          if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
          foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses) {
            if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
            string ip = ua.Address.ToString();
            if (ip.StartsWith("127.") || ip.StartsWith("169.254.")) continue;
            int score = ip.StartsWith("192.168.") ? 4 : (ip.StartsWith("10.") ? 3 : (Is172Private(ip) ? 2 : 1));
            if (score > bestScore) { bestScore = score; best = ip; }
          }
        }
      } catch {}
      return best;
    }

    private static bool Is172Private(string ip) {
      string[] p = ip.Split('.');
      int second;
      return p.Length == 4 && p[0] == "172" && int.TryParse(p[1], out second) && second >= 16 && second <= 31;
    }

    public void Dispose() {
      try { notify.Visible = false; notify.Dispose(); } catch {}
    }
  }

  static class Program {
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    public static bool IsPortOpen(string host, int port) {
      TcpClient cli = new TcpClient();
      try { IAsyncResult ar = cli.BeginConnect(host, port, null, null); return ar.AsyncWaitHandle.WaitOne(350) && cli.Connected; }
      catch { return false; } finally { try { cli.Close(); } catch {} }
    }

    public static void RunHidden(string exe, string args) {
      try {
        ProcessStartInfo psi = new ProcessStartInfo(exe, args);
        psi.CreateNoWindow = true; psi.UseShellExecute = false; psi.WindowStyle = ProcessWindowStyle.Hidden;
        Process p = Process.Start(psi); if (p != null) p.WaitForExit(10000);
      } catch {}
    }

    static int ReadPort(string envFile, int fallback) {
      if (!File.Exists(envFile)) return fallback;
      foreach (string line in File.ReadAllLines(envFile, Encoding.UTF8)) {
        int p; if (line.StartsWith("PORT=") && int.TryParse(line.Substring(5).Trim(), out p) && p > 0) return p;
      }
      return fallback;
    }

    [STAThread]
    static void Main(string[] args) {
      bool bgMode = Array.Exists(args, delegate(string a) { return string.Equals(a, "--background", StringComparison.OrdinalIgnoreCase); });
      bool createdNew;
      using (Mutex mutex = new Mutex(true, "Local\\COBIL_ONE_HOST_INSTANCE", out createdNew))
      using (EventWaitHandle showEv = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\COBIL_ONE_SHOW_WINDOW")) {
        if (!createdNew) { if (!bgMode) showEv.Set(); return; }
        try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { try { SetProcessDPIAware(); } catch {} }
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        string baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        string envFile = Path.Combine(baseDir, "data", ".env.local");
        Application.Run(new MainForm(baseDir, envFile, ReadPort(envFile, 3000), bgMode, showEv));
      }
    }
  }
}
