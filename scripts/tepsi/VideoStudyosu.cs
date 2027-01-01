// Video Stüdyosu'nu siyah pencere olmadan çalıştırır: sunucuyu gizli başlatır, saatin yanına simge koyar, paneli kendi penceresinde açar.
// VideoStudyosuKur.bat bunu Windows'taki hazır derleyiciyle (csc, C# 5) VideoStudyosu.exe yapar; derlenemezse Baslat.bat kullanılır.
//   --dene          yalnız çalışabildiğini gösterir (0 ile çıkar)
//   --kur <bat>     kurulum ve güncelleme penceresi: VideoStudyosuKur.bat'ı gizli çalıştırır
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
        int kur = Array.IndexOf(args, "--kur");
        if (kur >= 0 && kur + 1 < args.Length)
        {
            Application.Run(new Kur(args[kur + 1]));
            return 0;
        }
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
        if (File.Exists(Yol("araclar\\guncelleme-yarim"))) { try { Kur.Baslat(kok); } catch (Exception) { PencereliBaslat(); } ExitThread(); return; } // kesilen güncelleme tamamlanır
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
        i.EnvironmentVariables["VS_TEPSI"] = anahtar; i.EnvironmentVariables["VS_TEPSI_KUR"] = "1"; // güncelleme bu programın --kur penceresiyle yapılabilir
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
        if (d != null && d.IndexOf("\"is\":true") >= 0 && MessageBox.Show("Şu anda bir video ya da indirme sürüyor. Programı kapatırsanız yarım kalır.\n\nYine de kapatılsın mı?", Program.Ad, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        lock (kilit)
        {
            kapaniyor = true;
            Win.AgaciKapat(sunucu); // başlattığı programlar da kapansın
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
    public static Icon Simge(Size s) { using (Stream f = Assembly.GetExecutingAssembly().GetManifestResourceStream("simge.ico")) return new Icon(f, s); }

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

// Kurulum ve güncelleme penceresi (--kur <VideoStudyosuKur.bat>): dosyayı gizli çalıştırır, yazdıklarından ilerlemeyi gösterir.
class Kur : Form
{
    static readonly string[] ADIM = { "Hazırlanıyor", "Program indiriliyor", "Node.js hazırlanıyor", "Python hazırlanıyor", "Paketler yükleniyor (en uzun adım)", "Arayüz ve video motoru hazırlanıyor", "Ayarlar yapılıyor" };
    static readonly double[] SINIR = { 0, 0.02, 0.12, 0.22, 0.34, 0.80, 0.97, 1 };
    const string YARDIM = "https://celalkent.github.io/video-studyosu/#sorun";

    readonly string bat, gunlukYolu = Path.Combine(Path.GetTempPath(), "VideoStudyosu-kurulum.txt");
    readonly bool guncelleme = Environment.GetEnvironmentVariable("VS_GUNCELLE") == "1";
    readonly float k;
    readonly Label baslik = new Label(), adim = new Label(), yuzde = new Label(), alt = new Label();
    readonly Panel cubuk = new Panel();
    readonly FlowLayoutPanel dugmeler = new FlowLayoutPanel();
    readonly System.Windows.Forms.Timer saat = new System.Windows.Forms.Timer();
    readonly object kilit = new object();
    TextBox bilgi;
    Process is_;
    StreamWriter gunluk;
    int no; double oran, indirilen; DateTime adimBasi;
    string hata = "", klasor = "";
    bool suruyor;
    Mutex tek; // yalnız iş sürerken tutulur: açık kalan bitmiş pencere yeni güncellemeyi engellemez

    public Kur(string bat)
    {
        this.bat = bat;
        using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
        Text = Program.Ad; Icon = Tepsi.Simge(new Size(32, 32)); BackColor = Color.White; ForeColor = Color.FromArgb(20, 35, 32);
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; ClientSize = B(520, 330); DoubleBuffered = true;
        Panel ust = new Panel(); ust.BackColor = Color.FromArgb(15, 46, 40); ust.SetBounds(0, 0, ClientSize.Width, S(84)); Controls.Add(ust);
        PictureBox r = new PictureBox(); r.Image = Tepsi.Simge(B(44, 44)).ToBitmap(); r.SizeMode = PictureBoxSizeMode.StretchImage; r.SetBounds(S(28), S(20), S(44), S(44)); ust.Controls.Add(r);
        baslik.ForeColor = Color.White; baslik.Font = new Font("Segoe UI", 15f, FontStyle.Bold); baslik.AutoSize = true; baslik.Location = new Point(S(84), S(26)); ust.Controls.Add(baslik);
        adim.Font = new Font("Segoe UI", 11f, FontStyle.Bold); adim.SetBounds(S(28), S(112), S(400), S(26)); Controls.Add(adim);
        yuzde.Font = new Font("Segoe UI", 11f); yuzde.TextAlign = ContentAlignment.TopRight; yuzde.SetBounds(S(422), S(112), S(70), S(26)); Controls.Add(yuzde);
        cubuk.SetBounds(S(28), S(146), S(464), S(12)); cubuk.Paint += CubukCiz; Controls.Add(cubuk);
        typeof(Panel).GetProperty("DoubleBuffered", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(cubuk, true, null);
        alt.Font = new Font("Segoe UI", 10f); alt.ForeColor = Color.FromArgb(84, 102, 97); alt.SetBounds(S(28), S(174), S(464), S(92)); Controls.Add(alt);
        dugmeler.FlowDirection = FlowDirection.RightToLeft; dugmeler.SetBounds(S(20), S(274), S(480), S(44)); Controls.Add(dugmeler);
        saat.Interval = 200; saat.Tick += delegate { Ilerlet(); }; saat.Start();
        Shown += delegate { Basla(); Activate(); };
    }

    int S(int x) { return (int)Math.Round(x * k); }
    Size B(int a, int b) { return new Size(S(a), S(b)); }

    void Basla()
    {
        bool ilk; tek = new Mutex(true, "VideoStudyosu-kurulum", out ilk);
        if (!ilk) { tek.Dispose(); MessageBox.Show(this, "Başka bir kurulum penceresi çalışıyor. O bitince yeniden deneyin.", Program.Ad, MessageBoxButtons.OK, MessageBoxIcon.Information); if (gunluk == null) Close(); return; }
        if (bilgi != null) { bilgi.Dispose(); bilgi = null; }
        baslik.Text = guncelleme ? "Video Stüdyosu güncelleniyor" : "Video Stüdyosu kuruluyor";
        alt.Text = guncelleme ? "Videolarınız, ayarlarınız ve şifreniz yerinde kalır.\nBitince program kendiliğinden açılır."
            : "Her şey kendiliğinden yapılır. İnternet hızınıza göre 10-20 dakika sürebilir.\nBu sırada başka işlerinizi yapabilirsiniz; bilgisayarı kapatmayın.";
        adim.Visible = yuzde.Visible = cubuk.Visible = true; adim.ForeColor = ForeColor; no = 0; oran = 0; indirilen = 0; hata = ""; adimBasi = DateTime.UtcNow; adim.Text = ADIM[0];
        Dugmeler("Vazgeç", (EventHandler)delegate { Close(); });
        try
        {
            if (gunluk != null) gunluk.Dispose();
            gunluk = new StreamWriter(gunlukYolu, false, new UTF8Encoding(true)); gunluk.AutoFlush = true;
        }
        catch (Exception) { gunluk = null; }
        ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /s /c \"\"" + bat + "\"\"");
        i.UseShellExecute = false; i.CreateNoWindow = true; i.WorkingDirectory = Path.GetTempPath();
        i.RedirectStandardInput = true; i.RedirectStandardOutput = true; i.RedirectStandardError = true; i.StandardOutputEncoding = Encoding.UTF8; i.StandardErrorEncoding = Encoding.UTF8;
        i.EnvironmentVariables["VS_PENCERE"] = "1";
        suruyor = true;
        Thread t = new Thread(delegate()
        {
            int kod = -1;
            try
            {
                lock (kilit) is_ = Process.Start(i);
                is_.StandardInput.Close();
                Thread h = new Thread(delegate() { Oku(is_.StandardError); }); h.IsBackground = true; h.Start();
                Oku(is_.StandardOutput); h.Join(5000); is_.WaitForExit(); kod = is_.ExitCode;
            }
            catch (Exception e) { hata = e.Message; }
            try { BeginInvoke((MethodInvoker)delegate { Bitti(kod); }); } catch (InvalidOperationException) { }
        });
        t.IsBackground = true; t.Start();
    }

    // curl ilerlemeyi satır sonu koymadan (\r ile) yazar; bu yüzden harf harf okunur
    void Oku(StreamReader o)
    {
        StringBuilder b = new StringBuilder(); int c;
        while ((c = o.Read()) >= 0) { if (c == '\n' || c == '\r') { Satir(b.ToString()); b.Length = 0; } else { b.Append((char)c); if (c == '%') Yuzde(b.ToString()); } }
        Satir(b.ToString());
    }
    static readonly Regex YUZDE = new Regex("^[#=O\\s-]*(\\d{1,3}[.,]\\d)%$");
    void Yuzde(string s) { Match m = YUZDE.Match(s); if (m.Success) indirilen = double.Parse(m.Groups[1].Value.Replace(',', '.'), System.Globalization.CultureInfo.InvariantCulture) / 100; }
    void Satir(string s)
    {
        if (s.Trim().Length == 0 || YUZDE.IsMatch(s)) return;
        lock (kilit) try { if (gunluk != null) gunluk.WriteLine(s); } catch (Exception) { }
        if (s.StartsWith("@@HATA ")) { hata = s.Substring(7).Trim(); return; }
        if (s.StartsWith("@@KLASOR ")) { klasor = s.Substring(9).Trim(); return; }
        Match m = Regex.Match(s, "^\\s*\\[([1-6])/6\\]"); if (!m.Success) return;
        int n = int.Parse(m.Groups[1].Value); try { BeginInvoke((MethodInvoker)delegate { no = n; indirilen = 0; adimBasi = DateTime.UtcNow; adim.Text = ADIM[n]; }); } catch (InvalidOperationException) { }
    }

    // Yüzde bilinmeyen işlerde çubuk giderek yavaşlayarak adımın sonuna yaklaşır; hiç geri gitmez
    void Ilerlet()
    {
        if (!suruyor) return;
        double sn = (DateTime.UtcNow - adimBasi).TotalSeconds, pay = Math.Max(indirilen * 0.95, 0.9 * (1 - Math.Exp(-sn / (no == 4 ? 150 : 40))));
        oran = Math.Max(oran, SINIR[no] + (SINIR[no + 1] - SINIR[no]) * pay); yuzde.Text = "%" + (int)(oran * 100); cubuk.Invalidate();
    }
    void CubukCiz(object s, PaintEventArgs e)
    {
        e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        Yuvarlak(e.Graphics, Color.FromArgb(228, 235, 232), cubuk.Width); int w = (int)(cubuk.Width * oran); if (w >= cubuk.Height) Yuvarlak(e.Graphics, Color.FromArgb(11, 122, 98), w);
    }
    void Yuvarlak(Graphics g, Color c, int w)
    {
        int h = cubuk.Height - 1; using (System.Drawing.Drawing2D.GraphicsPath p = new System.Drawing.Drawing2D.GraphicsPath())
        { p.AddArc(0, 0, h, h, 90, 180); p.AddArc(w - h - 1, 0, h, h, 270, 180); p.CloseFigure(); using (Brush f = new SolidBrush(c)) g.FillPath(f, p); }
    }

    void Bitti(int kod)
    {
        suruyor = false; tek.Dispose();
        if (kod != 0) { Hata(); return; }
        oran = 1; cubuk.Invalidate(); yuzde.Text = "%100";
        if (guncelleme) { ProgramiAc(true); Close(); return; }
        baslik.Text = "Kurulum tamam"; adim.Visible = yuzde.Visible = cubuk.Visible = false;
        string sifre = "", ad = "";
        try { string s = File.ReadAllText(Path.Combine(klasor, "Giris-Bilgileri.txt")); ad = Regex.Match(s, "Kullanıcı adı\\s+(\\S+)").Groups[1].Value; sifre = Regex.Match(s, "Şifre\\s+(\\S+)").Groups[1].Value; } catch (Exception) { }
        alt.SetBounds(S(28), S(106), S(464), S(154));
        if (sifre == "") { alt.Text = "Program artık masaüstündeki \"Video Stüdyosu\" simgesiyle açılır."; Dugmeler("Programı aç", (EventHandler)delegate { ProgramiAc(false); Close(); }); return; }
        alt.Text = "Programa girerken sorulacak bilgiler:\n\n\n\n\n\nBu bilgiler program klasöründeki Giris-Bilgileri.txt dosyasında da durur:\n" + klasor; alt.AutoEllipsis = true;
        bilgi = new TextBox(); bilgi.Multiline = true; bilgi.ReadOnly = true; bilgi.BorderStyle = BorderStyle.None; bilgi.BackColor = Color.FromArgb(240, 246, 243); bilgi.Font = new Font("Consolas", 13f);
        bilgi.Text = "\r\n  Kullanıcı adı  " + ad + "\r\n  Şifre          " + sifre; bilgi.SetBounds(S(28), S(134), S(464), S(78)); bilgi.TabStop = false; Controls.Add(bilgi); bilgi.BringToFront();
        Dugmeler("Programı aç", (EventHandler)delegate { ProgramiAc(false); Close(); }, "Şifreyi kopyala", (EventHandler)delegate(object d, EventArgs e) { try { Clipboard.SetText(sifre); ((Button)d).Text = "Kopyalandı"; } catch (Exception) { } });
    }
    void Hata()
    {
        baslik.Text = guncelleme ? "Güncelleme tamamlanamadı" : "Kurulum tamamlanamadı"; adim.ForeColor = Color.FromArgb(176, 42, 30); adim.Text = "Yarıda kaldı";
        alt.Text = (hata == "" ? "Beklenmeyen bir sorun oldu." : hata) + "\n\n" + "Yeniden denerseniz biten adımlar atlanır. Videolarınız silinmez.";
        Dugmeler("Yeniden dene", (EventHandler)delegate { Basla(); }, "Yardım", (EventHandler)delegate { Ac(YARDIM); }, "Ayrıntılar", (EventHandler)delegate { Ac(gunlukYolu); });
        Activate();
    }

    void Dugmeler(params object[] x)
    {
        dugmeler.SuspendLayout(); while (dugmeler.Controls.Count > 0) dugmeler.Controls[0].Dispose();
        for (int i = 0; i < x.Length; i += 2)
        {
            Button b = new Button(); b.Text = (string)x[i]; b.Click += (EventHandler)x[i + 1]; b.AutoSize = true; b.MinimumSize = B(112, 34); b.Font = new Font("Segoe UI", 10f); b.FlatStyle = FlatStyle.Flat;
            bool ana = i == 0 && b.Text != "Vazgeç"; b.BackColor = ana ? Color.FromArgb(11, 122, 98) : Color.White; b.ForeColor = ana ? Color.White : ForeColor; b.FlatAppearance.BorderColor = ana ? b.BackColor : Color.FromArgb(205, 216, 211);
            dugmeler.Controls.Add(b); if (i == 0) ActiveControl = b;
        }
        dugmeler.ResumeLayout();
    }

    void ProgramiAc(bool guncellendi)
    {
        foreach (string v in new string[] { "VS_GUNCELLE", "VS_KLASOR", "VS_PENCERE" }) Environment.SetEnvironmentVariable(v, null);
        string exe = Path.Combine(klasor, "VideoStudyosu.exe"); bool var_ = File.Exists(exe);
        try { ProcessStartInfo i = new ProcessStartInfo(var_ ? exe : Path.Combine(klasor, "Baslat.bat"), var_ && guncellendi ? "--guncellendi" : ""); i.WorkingDirectory = klasor; Process.Start(i); } catch (Exception e) { MessageBox.Show(e.Message, Program.Ad); }
    }
    static void Ac(string s) { try { Process.Start(s); } catch (Exception) { } }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (suruyor && e.CloseReason == CloseReason.UserClosing && MessageBox.Show(this, (guncelleme ? "Güncelleme" : "Kurulum") + " sürüyor. Yarıda bırakılsın mı?\n\nSonra yeniden başlatırsanız kaldığı yerden sürer.", Program.Ad, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) { e.Cancel = true; return; }
        if (suruyor) { suruyor = false; lock (kilit) Win.AgaciKapat(is_); }
        base.OnFormClosing(e);
    }

    // Güncelleme siyah pencere açmadan başlasın: programın kopyası geçici klasörden kurulumu yürütür
    public static void Baslat(string kok)
    {
        string d = Path.Combine(Path.GetTempPath(), "VideoStudyosu-kur"); Directory.CreateDirectory(d);
        string exe = Path.Combine(d, "VideoStudyosu-Kurulum.exe"), bat = Path.Combine(d, "VideoStudyosuKur.bat");
        File.Copy(Assembly.GetExecutingAssembly().Location, exe, true); File.Copy(Path.Combine(kok, "VideoStudyosuKur.bat"), bat, true);
        ProcessStartInfo i = new ProcessStartInfo(exe, "--kur \"" + bat + "\""); i.UseShellExecute = false; i.WorkingDirectory = d;
        i.EnvironmentVariables["VS_KLASOR"] = kok; i.EnvironmentVariables["VS_GUNCELLE"] = "1"; Process.Start(i);
    }
}

static class Win
{
    public static void AgaciKapat(Process p)
    {
        try
        {
            if (p == null || p.HasExited) return;
            ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "taskkill.exe"), "/PID " + p.Id + " /T /F");
            i.UseShellExecute = false; i.CreateNoWindow = true;
            using (Process k = Process.Start(i)) k.WaitForExit(10000);
        }
        catch (Exception) { }
    }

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
