// Video Stüdyosu'nu siyah pencere olmadan çalıştırır: sunucuyu gizli başlatır, saatin yanına simge koyar, paneli kendi penceresinde açar.
// VideoStudyosuKur.bat bunu Windows'taki hazır derleyiciyle (csc, C# 5) VideoStudyosu.exe yapar; derlenemezse Baslat.bat kullanılır.
//   --dene          yalnız çalışabildiğini gösterir (0 ile çıkar)
//   --guncellendi   güncellemeden sonra açıldı: açık sayfa kendini yeniler, ikinci pencere açılmaz
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Video Stüdyosu")]
[assembly: AssemblyProduct("Video Stüdyosu")]
[assembly: AssemblyDescription("Video Stüdyosu")]

static class Program
{
    public const string Ad = "Video Stüdyosu";

    [STAThread]
    static int Main(string[] args)
    {
        if (Array.IndexOf(args, "--dene") >= 0) return 0;
        string kok = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        Win.SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string no = "VideoStudyosu-" + Ozet(kok.ToLowerInvariant());
        bool ilk;
        using (Mutex tek = new Mutex(true, no, out ilk))
        using (EventWaitHandle ac = new EventWaitHandle(false, EventResetMode.AutoReset, no + "-ac"))
        {
            // Zaten çalışıyor: çalışan kopya penceresini öne getirir
            if (!ilk) { Win.AllowSetForegroundWindow(-1); ac.Set(); return 0; }
            try { Application.Run(new Tepsi(kok, Array.IndexOf(args, "--guncellendi") >= 0, ac)); }
            finally { tek.ReleaseMutex(); }
        }
        return 0;
    }

    static string Ozet(string s) { uint h = 2166136261; foreach (char c in s) h = unchecked((h ^ c) * 16777619); return h.ToString("x8"); }
}

class Tepsi : ApplicationContext
{
    const int GUNCELLENIYOR = 75, PORT_DOLU = 76, EN_COK_DENEME = 3;

    readonly string kok, url, anahtar = Guid.NewGuid().ToString("N");
    readonly bool guncellendi;
    readonly Control ui = new Control();
    readonly IntPtr grup = Win.OlunceKapat();
    readonly object kilit = new object();
    NotifyIcon simge;
    Form acilis;
    Process sunucu;
    StreamWriter gunluk;
    volatile bool kapaniyor, hazir;

    public Tepsi(string kok, bool guncellendi, EventWaitHandle ac)
    {
        this.kok = kok; this.guncellendi = guncellendi;
        url = "http://localhost:" + Port() + "/";
        IntPtr h = ui.Handle; // pencere tutamacı burada oluşsun: BeginInvoke ister
        Win.Sonra(ui, Basla);
        Thread t = new Thread(delegate() { while (true) { ac.WaitOne(); Ui(delegate { if (hazir) PencereAc(); }); } });
        t.IsBackground = true; t.Start();
    }

    void Basla()
    {
        if (File.Exists(Yol("araclar\\guncelleme-yarim"))) { PencereliBaslat(); ExitThread(); return; } // kesilen güncelleme tamamlanır
        if (!File.Exists(NodeYolu()) || !Directory.Exists(Yol("node_modules")))
        {
            Mesaj("Program dosyaları eksik. VideoStudyosuKur.bat dosyasına çift tıklayıp kurulumu yeniden çalıştırın. Videolarınız silinmez.", MessageBoxIcon.Warning);
            ExitThread(); return;
        }
        if (PanelMi()) { PencereAc(); ExitThread(); return; } // Baslat.bat ile açılmış

        simge = new NotifyIcon();
        simge.Icon = Simge(SystemInformation.SmallIconSize);
        simge.Text = Program.Ad + " açılıyor...";
        ContextMenuStrip m = new ContextMenuStrip();
        ToolStripItem ilk = m.Items.Add("Aç", null, delegate { if (hazir) PencereAc(); });
        ilk.Font = new Font(ilk.Font, FontStyle.Bold);
        m.Items.Add("Yama Notları", null, delegate { if (hazir) Ac(url + "#/notlar"); });
        m.Items.Add(new ToolStripSeparator());
        m.Items.Add("Programı Kapat", null, delegate { Kapat(); });
        simge.ContextMenuStrip = m;
        simge.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left && hazir) PencereAc(); };
        simge.Visible = true;
        SystemEvents.SessionEnding += delegate { kapaniyor = true; };

        acilis = AcilisEkrani(); acilis.Show(); acilis.Activate();
        Thread t = new Thread(Surdur); t.IsBackground = true; t.Start();
    }

    // Sunucuyu çalıştırır; beklenmedik biçimde kapanırsa en çok 3 kez yeniden açar
    void Surdur()
    {
        int deneme = 0; bool ilkAcilis = true;
        while (true)
        {
            DateTime basla = DateTime.UtcNow;
            int kod;
            try
            {
                lock (kilit) { if (kapaniyor) return; sunucu = SunucuBaslat(); }
                while (!sunucu.WaitForExit(400))
                    if (!hazir && Sor() != null) { hazir = true; bool ilk = ilkAcilis; ilkAcilis = false; Ui(delegate { Hazir(ilk); }); }
                kod = sunucu.ExitCode;
            }
            catch (Exception e) { Yaz("[hata] " + e.Message); kod = 1; }
            hazir = false;
            if (kapaniyor) return;
            if (kod == GUNCELLENIYOR) { Ui(Bitir); return; }
            if (DateTime.UtcNow - basla > TimeSpan.FromMinutes(10)) deneme = 0;
            if (kod == PORT_DOLU || ++deneme > EN_COK_DENEME) { int k = kod; Ui(delegate { Hata(k); }); return; }
            Yaz("[uyarı] Program " + kod + " koduyla kapandı, yeniden açılıyor.");
            Ui(delegate { simge.Text = Program.Ad + " yeniden açılıyor..."; });
            Thread.Sleep(3000);
        }
    }

    Process SunucuBaslat()
    {
        ProcessStartInfo i = new ProcessStartInfo(NodeYolu(), "server.js");
        i.WorkingDirectory = kok; i.UseShellExecute = false; i.CreateNoWindow = true;
        i.RedirectStandardOutput = true; i.RedirectStandardError = true;
        i.StandardOutputEncoding = Encoding.UTF8; i.StandardErrorEncoding = Encoding.UTF8;
        // Baslat.bat ile aynı ortam
        string claude = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local\\bin");
        i.EnvironmentVariables["PATH"] = Yol("araclar\\node") + ";" + Yol("araclar\\python") + ";" + Environment.GetEnvironmentVariable("PATH") + ";" + claude;
        i.EnvironmentVariables["PYTHONUTF8"] = "1";
        i.EnvironmentVariables["VS_TEPSI"] = anahtar;
        Process p = new Process(); p.StartInfo = i;
        p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Yaz(e.Data); };
        p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Yaz(e.Data); };
        p.Start();
        Win.AssignProcessToJobObject(grup, p.Handle); // bu program zorla kapatılırsa sunucu sahipsiz kalmaz
        p.BeginOutputReadLine(); p.BeginErrorReadLine();
        return p;
    }

    void Hazir(bool ilk)
    {
        simge.Text = Program.Ad;
        if (!ilk) return; // yeniden açıldı: kullanıcının sayfası duruyor
        if (!guncellendi) { PencereAc(); AcilisKapat(); Tanit(); return; }
        // Güncellemeden önce açık olan sayfa birkaç saniyede bir yoklar ve yenilenir; yoksa pencere açılır
        Win.Sonra(ui, delegate
        {
            string d = Sor() ?? "";
            if (d.IndexOf("\"sayfa\":true") < 0) { PencereKapat(); Ac(url + Onceki()); } // açık kalan pencere eski sürümün sayfasını gösterir
            AcilisKapat(); Tanit();
        }, 10000);
    }

    // Siyah pencerenin yerine ne geldiği bir kez anlatılır
    void Tanit()
    {
        string f = Yol("araclar\\tepsi-tanitildi"); if (File.Exists(f)) return;
        simge.ShowBalloonTip(10000, Program.Ad + " burada çalışıyor", "Pencereyi kapatsanız da işler sürer. Programı kapatmak için bu simgeye sağ tıklayın.", ToolTipIcon.None);
        try { File.WriteAllText(f, "1"); } catch (Exception) { }
    }

    void Hata(int kod)
    {
        AcilisKapat();
        string neden = "";
        if (kod == PORT_DOLU) neden = "Programın adresini başka bir uygulama kullanıyor. Bilgisayarı yeniden başlatıp tekrar deneyin.";
        else neden = "Program açılamadı ya da beklenmedik biçimde kapandı. Masaüstündeki simgeye yeniden çift tıklayın.\n\nYine olursa şu iki dosyayı destek için gönderin:\n" + Yol("data\\son-hata.txt") + "\n" + Yol("data\\gunluk.txt");
        Mesaj(neden, MessageBoxIcon.Error);
        Bitir();
    }

    void Kapat()
    {
        string d = Sor();
        if (d != null && d.IndexOf("\"is\":true") >= 0 && MessageBox.Show("Şu anda bir video hazırlanıyor ya da yükleniyor. Programı kapatırsanız yarım kalır.\n\nYine de kapatılsın mı?", Program.Ad, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        lock (kilit)
        {
            kapaniyor = true;
            try
            {
                if (sunucu != null && !sunucu.HasExited)
                {
                    ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "taskkill.exe"), "/PID " + sunucu.Id + " /T /F"); // başlattığı programlar da kapansın
                    i.UseShellExecute = false; i.CreateNoWindow = true;
                    using (Process k = Process.Start(i)) k.WaitForExit(10000);
                }
            }
            catch (Exception) { }
        }
        PencereKapat();
        Bitir();
    }

    void Bitir() { kapaniyor = true; AcilisKapat(); if (simge != null) { simge.Visible = false; simge.Dispose(); } ExitThread(); }

    // ---- Pencere ----------------------------------------------------------------
    void PencereAc()
    {
        IntPtr w = Pencere();
        if (w != IntPtr.Zero) { if (Win.IsIconic(w)) Win.ShowWindow(w, Win.SW_RESTORE); Win.SetForegroundWindow(w); return; }
        Ac(url + Onceki());
    }

    // Panel Edge'in adres çubuğu olmayan penceresinde açılır; Edge yoksa varsayılan tarayıcıda
    void Ac(string adres)
    {
        string edge = Edge();
        try { if (edge != null) { Process.Start(edge, "--no-first-run --app=" + adres); return; } } catch (Exception) { }
        try { Process.Start(adres); } catch (Exception) { Mesaj("Tarayıcı açılamadı. Tarayıcınıza şu adresi yazın: " + url, MessageBoxIcon.Information); }
    }

    static void PencereKapat() { IntPtr w = Pencere(); if (w != IntPtr.Zero) Win.PostMessage(w, Win.WM_CLOSE, IntPtr.Zero, IntPtr.Zero); }

    static string Edge()
    {
        foreach (RegistryKey r in new RegistryKey[] { Registry.CurrentUser, Registry.LocalMachine })
            using (RegistryKey k = r.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe"))
            {
                string f = k == null ? null : k.GetValue("") as string;
                if (f != null && File.Exists(f)) return f;
            }
        return null;
    }

    static IntPtr Pencere()
    {
        IntPtr bulunan = IntPtr.Zero;
        Win.EnumWindows(delegate(IntPtr w, IntPtr l)
        {
            if (!Win.IsWindowVisible(w)) return true;
            StringBuilder b = new StringBuilder(200); Win.GetWindowText(w, b, 200);
            if (b.ToString() != Program.Ad) return true;
            uint pid; Win.GetWindowThreadProcessId(w, out pid);
            try { using (Process p = Process.GetProcessById((int)pid)) if (p.ProcessName.Equals("msedge", StringComparison.OrdinalIgnoreCase)) { bulunan = w; return false; } } catch (Exception) { }
            return true;
        }, IntPtr.Zero);
        return bulunan;
    }

    // Kurulum önceki sürümü yazdıysa (scripts/yerlestir.js) sayfaya bir kez bildirilir: Yama Notları açılır
    string Onceki()
    {
        string f = Yol("araclar\\onceki-surum.txt");
        try { if (File.Exists(f)) { string v = File.ReadAllText(f).Trim(); File.Delete(f); if (Regex.IsMatch(v, "^\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}$")) return "?onceki=" + v; } } catch (Exception) { }
        return "";
    }

    Form AcilisEkrani()
    {
        float k; using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
        Form f = new Form();
        f.Text = Program.Ad; f.FormBorderStyle = FormBorderStyle.None; f.StartPosition = FormStartPosition.CenterScreen;
        f.BackColor = Color.FromArgb(15, 46, 40); f.ClientSize = new Size((int)(380 * k), (int)(150 * k)); f.Icon = Simge(new Size(32, 32));
        PictureBox r = new PictureBox(); int b = (int)(48 * k);
        r.Image = Simge(new Size(b, b)).ToBitmap(); r.SizeMode = PictureBoxSizeMode.StretchImage; r.SetBounds((int)(28 * k), (int)(30 * k), b, b);
        Label ad = new Label(); ad.Text = Program.Ad; ad.ForeColor = Color.White; ad.Font = new Font("Segoe UI", 15f, FontStyle.Bold); ad.AutoSize = true; ad.Location = new Point((int)(90 * k), (int)(26 * k));
        Label y = new Label(); y.Text = guncellendi ? "Güncellendi, açılıyor..." : "Açılıyor, birkaç saniye sürer..."; y.ForeColor = Color.FromArgb(178, 205, 196); y.Font = new Font("Segoe UI", 10f); y.AutoSize = true; y.Location = new Point((int)(92 * k), (int)(58 * k));
        ProgressBar p = new ProgressBar(); p.Style = ProgressBarStyle.Marquee; p.MarqueeAnimationSpeed = 30; p.SetBounds((int)(28 * k), (int)(108 * k), (int)(324 * k), (int)(6 * k));
        f.Controls.AddRange(new Control[] { r, ad, y, p });
        return f;
    }
    void AcilisKapat() { if (acilis != null) { acilis.Close(); acilis.Dispose(); acilis = null; } }

    // ---- Yardımcılar ------------------------------------------------------------
    string Yol(string f) { return Path.Combine(kok, f); }
    string NodeYolu() { return Yol("araclar\\node\\node.exe"); }
    void Ui(MethodInvoker is_) { try { ui.BeginInvoke(is_); } catch (InvalidOperationException) { } }
    void Mesaj(string s, MessageBoxIcon i) { MessageBox.Show(s, Program.Ad, MessageBoxButtons.OK, i); }
    void PencereliBaslat() { ProcessStartInfo i = new ProcessStartInfo(Yol("Baslat.bat")); i.WorkingDirectory = kok; Process.Start(i); }
    static Icon Simge(Size s) { using (Stream f = Assembly.GetExecutingAssembly().GetManifestResourceStream("simge.ico")) return new Icon(f, s); }

    int Port()
    {
        int p;
        try { foreach (string s in File.ReadAllLines(Yol(".env"))) { Match m = Regex.Match(s, "^\\s*PORT\\s*=\\s*[\"']?(\\d{2,5})"); if (m.Success && int.TryParse(m.Groups[1].Value, out p)) return p; } } catch (Exception) { }
        return int.TryParse(Environment.GetEnvironmentVariable("PORT"), out p) ? p : 3100;
    }

    // Kendi başlattığımız sunucunun durumu: {"is":iş sürüyor mu,"sayfa":panel açık mı}; yanıt yoksa null
    string Sor() { try { return Getir("tepsi", anahtar); } catch (Exception) { return null; } }
    // Aynı adreste başka bir program olabilir: panel girişsiz isteğe JSON ile 401 döner
    bool PanelMi()
    {
        try { Getir("api/settings/ai", null); return true; }
        catch (WebException e) { HttpWebResponse r = e.Response as HttpWebResponse; using (r) return r != null && r.StatusCode == HttpStatusCode.Unauthorized && (r.ContentType ?? "").IndexOf("json") >= 0; }
        catch (Exception) { return false; }
    }
    string Getir(string yol, string ak)
    {
        HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url.Replace("localhost", "127.0.0.1") + yol);
        q.Timeout = 3000; q.Proxy = null; q.KeepAlive = false; if (ak != null) q.Headers["X-Tepsi"] = ak;
        using (WebResponse r = q.GetResponse()) using (StreamReader s = new StreamReader(r.GetResponseStream())) return s.ReadToEnd();
    }

    // Siyah pencerede görünen yazılar data\gunluk.txt'ye gider
    void Yaz(string s)
    {
        lock (ui)
            try
            {
                if (gunluk == null)
                {
                    string f = Yol("data\\gunluk.txt"), eski = Yol("data\\gunluk-eski.txt"); Directory.CreateDirectory(Yol("data"));
                    if (File.Exists(f) && new FileInfo(f).Length > 2000000) { File.Delete(eski); File.Move(f, eski); }
                    gunluk = new StreamWriter(f, true, new UTF8Encoding(false)); gunluk.AutoFlush = true;
                }
                gunluk.WriteLine(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + s);
            }
            catch (Exception) { }
    }
}

static class Win
{
    public const int SW_RESTORE = 9; public const uint WM_CLOSE = 0x10;
    public delegate bool PencereIs(IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int n);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] public static extern bool EnumWindows(PencereIs f, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr w, StringBuilder b, int n);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string ad);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr j, int c, ref Genis g, int n);
    [DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);

    [StructLayout(LayoutKind.Sequential)]
    struct Temel { public long a, b; public uint LimitFlags; public UIntPtr c, d; public uint e; public UIntPtr f; public uint g, h; }
    [StructLayout(LayoutKind.Sequential)]
    struct Genis { public Temel temel; public ulong a, b, c, d, e, f; public UIntPtr g, h, i, j; }

    // KILL_ON_JOB_CLOSE | SILENT_BREAKAWAY_OK: yalnız sunucu bağlanır, onun başlattığı güncelleme ayakta kalır
    public static IntPtr OlunceKapat()
    {
        IntPtr j = CreateJobObject(IntPtr.Zero, null);
        Genis g = new Genis(); g.temel.LimitFlags = 0x2000 | 0x1000;
        SetInformationJobObject(j, 9, ref g, Marshal.SizeOf(typeof(Genis)));
        return j;
    }

    public static void Sonra(Control ui, MethodInvoker is_, int ms = 1)
    {
        System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(); t.Interval = ms;
        t.Tick += delegate { t.Stop(); t.Dispose(); is_(); };
        t.Start();
    }
}
