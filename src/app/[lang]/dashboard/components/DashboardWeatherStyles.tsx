const weatherStyles = `
  @keyframes rainFall { 0% { transform: translateY(-100px); } 100% { transform: translateY(600px); } }
  @keyframes snowFall { 0% { transform: translateY(-20px) rotate(0deg); } 100% { transform: translateY(600px) rotate(360deg); } }
  @keyframes mistDrift { 0% { transform: translateX(-150px) translateY(50px); } 50% { transform: translateX(350px) translateY(20px); } 100% { transform: translateX(-150px) translateY(50px); } }
  @keyframes sparkleFloat { 0% { transform: translateY(80px) scale(0.6); opacity: 0; } 25% { opacity: 0.75; } 75% { opacity: 0.75; } 100% { transform: translateY(-80px) scale(1.1); opacity: 0; } }
  @keyframes textFadeIn { 0% { opacity: 0.4; transform: translateY(2px); } 100% { opacity: 1; transform: translateY(0); } }
  .weather-text-fade { animation: textFadeIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; display: inline-flex; align-items: center; gap: 4px; }
  .rain-line { position: absolute; width: 1.5px; height: 35px; background: linear-gradient(transparent, rgba(37, 99, 235, 0.28)); animation: rainFall 0.8s linear infinite; mix-blend-mode: multiply; pointer-events: none; }
  .snow-dot { position: absolute; width: 6px; height: 6px; background: rgba(56, 189, 248, 0.45); border-radius: 50%; animation: snowFall 3s linear infinite; mix-blend-mode: multiply; pointer-events: none; }
  .mist-cloud-layer { position: absolute; background: radial-gradient(circle, rgba(148, 163, 184, 0.16) 0%, transparent 70%); filter: blur(15px); border-radius: 50%; animation: mistDrift 15s ease-in-out infinite; pointer-events: none; }
  .sun-sparkle { position: absolute; width: 8px; height: 8px; background: radial-gradient(circle, rgba(245, 158, 11, 0.75) 0%, rgba(217, 119, 6, 0.4) 50%, rgba(217, 119, 6, 0) 100%); border-radius: 50%; animation: sparkleFloat 4.5s ease-in-out infinite; mix-blend-mode: multiply; pointer-events: none; filter: drop-shadow(0 0 3.5px rgba(245, 158, 11, 0.35)); }
  .dark .rain-line { background: linear-gradient(transparent, rgba(96, 165, 250, 0.22)); mix-blend-mode: overlay; }
  .dark .snow-dot { background: rgba(255, 255, 255, 0.45); mix-blend-mode: overlay; }
  .dark .mist-cloud-layer { background: radial-gradient(circle, rgba(220, 225, 235, 0.12) 0%, transparent 70%); }
  .dark .sun-sparkle { background: radial-gradient(circle, rgba(253, 224, 71, 0.85) 0%, rgba(251, 191, 36, 0.45) 50%, rgba(251, 191, 36, 0) 100%); mix-blend-mode: screen; filter: drop-shadow(0 0 3.5px rgba(251, 191, 36, 0.55)); }
`

export function DashboardWeatherStyles() {
  return <style dangerouslySetInnerHTML={{ __html: weatherStyles }} />
}
