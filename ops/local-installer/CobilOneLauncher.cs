using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace CobilOneLauncher {
  public class MainForm : Form {
    private readonly string baseDir, envFile, url;
    private readonly int port;
    private readonly EventWaitHandle showEvent;
    private WebView2 webView;
    private Panel overlay, card;
    private Label statusLbl;
    private TrayHelper tray;
    private Process nodeProc;
    private StreamWriter logWriter;
    private volatile bool closing, serverReady;
    private bool allowShow, realExit, firstNavDone, webViewStarted, balloonShown;

    public MainForm(string baseDir, string envFile, int port, bool background, EventWaitHandle showEvent) {
      this.baseDir = baseDir; this.envFile = envFile; this.port = port; this.showEvent = showEvent;
      this.allowShow = !background;
      this.url = "http://127.0.0.1:" + port + "/ko/login";
      Text = "코빌원 (COBIL-ONE)"; BackColor = Color.White;
      Size = new Size(1440, 900); MinimumSize = new Size(1024, 680);
      StartPosition = FormStartPosition.CenterScreen;
      ShowInTaskbar = !background;
      Rectangle wa = Screen.PrimaryScreen.WorkingArea;
      if (wa.Width <= 1440 || wa.Height <= 900) WindowState = FormWindowState.Maximized;
      Icon appIcon = null;
      try { appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); Icon = appIcon; } catch {}
      tray = new TrayHelper(appIcon, port, RestoreFromTray, RequestFullExit);
      BuildUi();
      StartShowSignalWatcher();
      HandleCreated += delegate { StartServerAndLoad(); };
      FormClosing += OnMainClosing;
      FormClosed += delegate { ShutdownRuntime(); };
    }

    protected override void SetVisibleCore(bool value) {
      if (!allowShow && value) { value = false; if (!IsHandleCreated) CreateHandle(); }
      base.SetVisibleCore(value);
    }

    private void BuildUi() {
      webView = new WebView2(); webView.Dock = DockStyle.Fill;
      overlay = new Panel(); overlay.Dock = DockStyle.Fill; overlay.BackColor = Color.FromArgb(248, 250, 252);
      card = new Panel(); card.Size = new Size(440, 196); card.BackColor = Color.White;
      Panel hdr = new Panel(); hdr.Dock = DockStyle.Top; hdr.Height = 56; hdr.BackColor = Color.FromArgb(15, 31, 61);
      Label title = new Label(); title.Text = "COBIL-ONE"; title.ForeColor = Color.White;
      title.Font = new Font("Malgun Gothic", 15f, FontStyle.Bold); title.AutoSize = true; title.Location = new Point(20, 14);
      hdr.Controls.Add(title);
      statusLbl = new Label(); statusLbl.Text = "COBIL-ONE 시작 중...";
      statusLbl.Font = new Font("Malgun Gothic", 10.5f, FontStyle.Regular);
      statusLbl.ForeColor = Color.FromArgb(30, 41, 59); statusLbl.Location = new Point(22, 82); statusLbl.Size = new Size(396, 38);
      ProgressBar bar = new ProgressBar(); bar.Style = ProgressBarStyle.Marquee; bar.MarqueeAnimationSpeed = 28;
      bar.Location = new Point(22, 134); bar.Size = new Size(396, 16);
      card.Controls.Add(hdr); card.Controls.Add(statusLbl); card.Controls.Add(bar);
      overlay.Controls.Add(card);
      overlay.Resize += delegate {
        card.Location = new Point(Math.Max(0, (overlay.ClientSize.Width - card.Width) / 2), Math.Max(0, (overlay.ClientSize.Height - card.Height) / 2));
      };
      Controls.Add(webView); Controls.Add(overlay); overlay.BringToFront();
    }

    private void StartShowSignalWatcher() {
      Thread t = new Thread(delegate() {
        while (!closing) {
          if (showEvent.WaitOne(500) && !closing && !IsDisposed) {
            try { BeginInvoke(new Action(RestoreFromTray)); } catch {}
          }
        }
      });
      t.IsBackground = true; t.Start();
    }

    private void RestoreFromTray() {
      if (closing || IsDisposed) return;
      allowShow = true; ShowInTaskbar = true; Show();
      if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
      Activate(); BringToFront();
      if (serverReady && !webViewStarted) InitWebViewAsync(url);
    }

    private void RequestFullExit() { realExit = true; Close(); }

    private void OnMainClosing(object sender, FormClosingEventArgs e) {
      if (!realExit && e.CloseReason == CloseReason.UserClosing) {
        e.Cancel = true; ShowInTaskbar = false; Hide();
        if (!balloonShown) {
          balloonShown = true;
          tray.ShowTip("코빌원 (COBIL-ONE)", "백그라운드에서 계속 실행 중입니다. (사내 접속 유지)\n완전 종료는 트레이 아이콘 우클릭 메뉴를 이용하세요.");
        }
      }
    }

    private void SetStatus(string msg) {
      if (closing || IsDisposed) return;
      if (InvokeRequired) { try { BeginInvoke(new Action<string>(SetStatus), msg); } catch {} return; }
      statusLbl.Text = msg;
    }

    private void StartServerAndLoad() {
      if (nodeProc != null) return;
      if (Program.IsPortOpen("127.0.0.1", port)) { serverReady = true; if (allowShow) InitWebViewAsync(url); return; }
      Thread bg = new Thread(delegate() {
        string err = null; bool ready = false;
        try {
          string nodeExe = Path.Combine(baseDir, "runtime", "node", "node.exe");
          string launcher = Path.Combine(baseDir, "ops", "local-installer", "launcher.mjs");
          string logDir = Path.Combine(baseDir, "logs"); Directory.CreateDirectory(logDir);
          string logPath = Path.Combine(logDir, "launcher.log");
          string args = string.Format("\"{0}\" --base-dir=\"{1}\" --app-dir=\"{2}\" --env-target=\"{3}\" --migrate --no-browser",
            launcher, baseDir, Path.Combine(baseDir, "app"), envFile);
          ProcessStartInfo psi = new ProcessStartInfo(nodeExe, args);
          psi.WorkingDirectory = baseDir; psi.CreateNoWindow = true; psi.UseShellExecute = false;
          psi.RedirectStandardOutput = true; psi.RedirectStandardError = true;
          psi.StandardOutputEncoding = Encoding.UTF8; psi.StandardErrorEncoding = Encoding.UTF8;
          nodeProc = Process.Start(psi);
          logWriter = new StreamWriter(logPath, false, Encoding.UTF8);
          object lk = new object();
          nodeProc.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) {
            if (e.Data == null) return;
            lock (lk) { try { logWriter.WriteLine(e.Data); logWriter.Flush(); } catch {} }
            if (e.Data.Contains("Initializing")) SetStatus("최초 1회 데이터베이스 준비 중...");
            else if (e.Data.Contains("Starting embedded")) SetStatus("내장 데이터베이스 시작 중...");
            else if (e.Data.Contains("데이터베이스 초기화")) SetStatus("데이터베이스 테이블 구성 중 (최초 1회 약 20~30초)...");
            else if (e.Data.Contains("Starting COBIL-ONE")) SetStatus("코빌원 앱 서버 시작 중...");
          };
          nodeProc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) {
            if (e.Data != null) lock (lk) { try { logWriter.WriteLine("[ERR] " + e.Data); logWriter.Flush(); } catch {} }
          };
          nodeProc.BeginOutputReadLine(); nodeProc.BeginErrorReadLine();
          for (int i = 0; i < 240; i++) {
            if (closing) return;
            if (nodeProc.HasExited) { err = "서버가 예기치 않게 종료되었습니다.\n로그: " + logPath; break; }
            if (Program.IsPortOpen("127.0.0.1", port)) { ready = true; break; }
            Thread.Sleep(500);
          }
          if (!ready && err == null) err = "서버 응답 시간이 초과되었습니다.\n로그: " + logPath;
        } catch (Exception ex) { err = "실행 오류: " + ex.Message; }
        if (closing || IsDisposed) return;
        BeginInvoke(new Action(delegate {
          if (closing || IsDisposed) return;
          if (!ready) { realExit = true; MessageBox.Show(err ?? "COBIL-ONE 시작 실패", "코빌원 (COBIL-ONE)", MessageBoxButtons.OK, MessageBoxIcon.Error); Close(); return; }
          serverReady = true;
          if (allowShow && !webViewStarted) InitWebViewAsync(url);
        }));
      });
      bg.IsBackground = true; bg.Start();
    }

    private async void InitWebViewAsync(string targetUrl) {
      if (webViewStarted) return;
      webViewStarted = true;
      try {
        SetStatus("코빌원 화면 불러오는 중...");
        string wvData = Path.Combine(baseDir, "data", "webview2"); Directory.CreateDirectory(wvData);
        CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, wvData, null);
        await webView.EnsureCoreWebView2Async(env);
        if (closing || IsDisposed) return;
        CoreWebView2Settings st = webView.CoreWebView2.Settings;
        st.AreDevToolsEnabled = false; st.IsStatusBarEnabled = false;
        st.AreDefaultContextMenusEnabled = true; st.IsZoomControlEnabled = true;
        webView.CoreWebView2.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs ev) {
          ev.Handled = true;
          if (string.IsNullOrEmpty(ev.Uri)) return;
          if (ev.Uri.StartsWith("http://127.0.0.1:") || ev.Uri.StartsWith("http://localhost:")) webView.CoreWebView2.Navigate(ev.Uri);
          else { try { Process.Start(ev.Uri); } catch {} }
        };
        webView.CoreWebView2.NavigationCompleted += delegate { if (!firstNavDone) { firstNavDone = true; overlay.Visible = false; } };
        webView.CoreWebView2.Navigate(targetUrl);
      } catch (WebView2RuntimeNotFoundException) {
        realExit = true; MessageBox.Show("Microsoft Edge WebView2 런타임이 필요합니다.\n설치 후 COBIL-ONE을 다시 실행해 주세요.", "코빌원 (COBIL-ONE)", MessageBoxButtons.OK, MessageBoxIcon.Error); Close();
      } catch (Exception ex) {
        realExit = true; MessageBox.Show("화면 초기화 오류: " + ex.Message, "코빌원 (COBIL-ONE)", MessageBoxButtons.OK, MessageBoxIcon.Error); Close();
      }
    }

    private void ShutdownRuntime() {
      closing = true;
      try { if (tray != null) tray.Dispose(); } catch {}
      try { if (webView != null) webView.Dispose(); } catch {}
      try { if (logWriter != null) logWriter.Dispose(); } catch {}
      if (nodeProc != null && !nodeProc.HasExited) {
        Program.RunHidden("taskkill.exe", "/PID " + nodeProc.Id + " /T /F");
        string llamaExe = Path.Combine(baseDir, "runtime", "llama", "llama-server.exe");
        if (File.Exists(llamaExe)) Program.RunHidden("taskkill.exe", "/IM llama-server.exe /F");
        string pgCtl = Path.Combine(baseDir, "runtime", "pgsql", "bin", "pg_ctl.exe");
        string pgData = Path.Combine(baseDir, "data", "pgdata");
        if (File.Exists(pgCtl) && Directory.Exists(pgData)) Program.RunHidden(pgCtl, string.Format("-D \"{0}\" -m fast stop", pgData));
      }
    }
  }
}
