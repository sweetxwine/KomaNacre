using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>The window: the library page, and a reader panel with tabs, a toolbar and the websites.</summary>
    sealed partial class MainForm : Form
    {
        const string AppOrigin = "https://app.komanacre.example";
        Color ink = Color.FromArgb(20, 20, 30), surface = Color.FromArgb(29, 28, 41), line = Color.FromArgb(62, 55, 82), accent = Color.FromArgb(170, 139, 250), text = Color.FromArgb(239, 235, 250);
        readonly float scale;
        readonly WebView2 library = new WebView2 { Dock = DockStyle.Fill };
        readonly Panel reader = new Panel { Dock = DockStyle.Fill, Visible = false };
        readonly Panel pageHost = new Panel { Dock = DockStyle.Fill };
        readonly FlowLayoutPanel toolbar = new FlowLayoutPanel { Dock = DockStyle.Top, WrapContents = false };
        readonly FlowLayoutPanel tabBar = new FlowLayoutPanel { Dock = DockStyle.Top, WrapContents = false, AutoScroll = true };
        readonly Label brand = new Label { Text = "KomaNacre", AutoSize = false, TextAlign = ContentAlignment.MiddleLeft };
        readonly Label statusLine = new Label { Dock = DockStyle.Bottom, Visible = false, UseMnemonic = false, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft, AccessibleName = "Status" };
        readonly TextBox address = new TextBox { BorderStyle = BorderStyle.FixedSingle, AccessibleName = "Address" };
        readonly ToolTip hints = new ToolTip();
        readonly Timer statusTimer = new Timer { Interval = 9000 };
        readonly Button libraryButton, back, forward, reload, go, bookmark, saveOffline, saveAll, closeTab, fullScreen;
        readonly ChapterStore store;
        readonly Worker worker;
        readonly bool softwareRendering;
        string[] archivesToOpen;
        CoreWebView2Environment environment;
        bool libraryReady, isFullScreen, allowClose, closing;
        Rectangle normalBounds;
        FormWindowState normalState;

        int S(int size) => (int)Math.Round(size * scale);

        public MainForm(string[] archives, bool forceSoftware)
        {
            // Not CreateGraphics: that creates the window now, before its size is known, and it opens off-centre.
            using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) scale = graphics.DpiX / 96f;
            archivesToOpen = archives;
            softwareRendering = forceSoftware || PreferredSoftwareRendering();
            Text = softwareRendering ? "KomaNacre (software rendering)" : "KomaNacre";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            Font = new Font("Segoe UI", 10);
            StartPosition = FormStartPosition.CenterScreen;
            var screen = Screen.PrimaryScreen.WorkingArea;
            ClientSize = new Size(Math.Min(S(1304), screen.Width - S(40)), Math.Min(S(820), screen.Height - S(60)));
            MinimumSize = new Size(Math.Min(S(1120), screen.Width), Math.Min(S(560), screen.Height));
            KeyPreview = true;
            AllowDrop = true;

            Controls.Add(library);
            Controls.Add(reader);
            // Docking runs from the last control added to the first. The page is added first so that it
            // gets the space that is left, and nothing covers the top of a website.
            reader.Controls.Add(pageHost);
            reader.Controls.Add(statusLine);
            reader.Controls.Add(toolbar);
            reader.Controls.Add(tabBar);
            statusLine.Height = S(32);
            statusLine.Padding = new Padding(S(14), 0, S(14), 0);
            toolbar.Height = S(55);
            toolbar.Padding = new Padding(S(10), S(5), S(10), S(4));
            tabBar.Height = S(48);
            tabBar.Padding = new Padding(S(10), S(3), S(6), S(3));
            brand.Font = new Font("Segoe UI Semibold", 11);
            brand.Size = new Size(S(108), S(36));
            tabBar.Controls.Add(brand);

            libraryButton = AddButton("Library", "Return to your library", (s, e) => ShowReader(false));
            back = AddButton("Back", "", (s, e) => { var core = Core; if (core != null && core.CanGoBack) core.GoBack(); });
            forward = AddButton("Forward", "", (s, e) => { var core = Core; if (core != null && core.CanGoForward) core.GoForward(); });
            reload = AddButton("Reload", "", (s, e) => Core?.Reload());
            address.Font = new Font("Segoe UI", 11);
            address.Margin = new Padding(S(12), S(8), S(8), 0);
            address.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; GoToAddress(); } };
            toolbar.Controls.Add(address);
            go = AddButton("Go", "", (s, e) => GoToAddress());
            bookmark = AddButton("Bookmark", "Save this page as your place in a series (Ctrl+S)", (s, e) => BookmarkPage());
            saveOffline = AddButton("Save offline", "Keep the chapter on this page on this computer", (s, e) => SaveThisPage(), "Stop saving");
            saveAll = AddButton("Save all", "Find every chapter of this series and save them one after another", (s, e) => FindAllChapters());
            closeTab = AddButton("Close tab", "You can also middle-click a tab", (s, e) => CloseTab(active));
            fullScreen = AddButton("Full screen", "F11", (s, e) => ToggleFullScreen());
            toolbar.SizeChanged += (s, e) => ResizeAddress();
            ApplyColors();
            ResizeAddress();

            statusTimer.Tick += (s, e) => { statusTimer.Stop(); statusLine.Visible = false; };
            store = new ChapterStore(Files.Chapters);
            worker = new Worker(this, store, () => environment, Send);
            worker.Saved += () => { SendChapters(); UpdateSaveButton(); };
            InitializeServices();
            Load += (s, e) => StartBrowser();
            DragEnter += (s, e) => { if (Dropped(e).Length > 0) e.Effect = DragDropEffects.Copy; };
            DragDrop += (s, e) => ImportArchives(Dropped(e));
        }
        static string[] Dropped(DragEventArgs e) => (e.Data.GetData(DataFormats.FileDrop) as string[] ?? new string[0]).Where(Files.IsArchive).ToArray();

        Button AddButton(string label, string hint, EventHandler click, string other = "")
        {
            var button = new Button { Text = label, Height = S(34), UseMnemonic = false };
            Style(button);
            button.Width = Math.Max(TextRenderer.MeasureText(label, button.Font).Width, TextRenderer.MeasureText(other, button.Font).Width) + S(20);
            if (hint.Length > 0) hints.SetToolTip(button, hint);
            button.Click += click;
            toolbar.Controls.Add(button);
            return button;
        }
        void Style(Button button)
        {
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderSize = 0;
            button.Font = new Font("Segoe UI Semibold", 10);
            button.Cursor = Cursors.Hand;
            button.Margin = new Padding(S(3), S(5), S(3), S(5));
            void Round(object sender, EventArgs e)
            {
                if (button.Width < 2 || button.Height < 2) return;
                var d = Math.Min(S(18), button.Height);
                using (var shape = new GraphicsPath())
                {
                    shape.AddArc(0, 0, d, d, 180, 90);
                    shape.AddArc(button.Width - d - 1, 0, d, d, 270, 90);
                    shape.AddArc(button.Width - d - 1, button.Height - d - 1, d, d, 0, 90);
                    shape.AddArc(0, button.Height - d - 1, d, d, 90, 90);
                    var old = button.Region;
                    button.Region = new Region(shape);
                    old?.Dispose();
                }
            }
            button.SizeChanged += Round;
            Round(null, null);
        }
        void PaintButton(Button button, bool primary)
        {
            button.BackColor = primary ? accent : surface;
            button.ForeColor = primary ? ink : text;
            button.FlatAppearance.MouseOverBackColor = primary ? ControlPaint.Light(accent, 0.3f) : line;
            button.FlatAppearance.MouseDownBackColor = line;
        }
        void ApplyColors()
        {
            BackColor = toolbar.BackColor = pageHost.BackColor = ink;
            tabBar.BackColor = address.BackColor = statusLine.BackColor = surface;
            address.ForeColor = statusLine.ForeColor = text;
            brand.ForeColor = accent;
            foreach (var button in toolbar.Controls.OfType<Button>()) PaintButton(button, button == bookmark);
            foreach (var tab in tabs) PaintTab(tab);
        }
        void SetPalette(JObject palette)
        {
            Color Read(string key) => ColorTranslator.FromHtml((string)palette[key]);
            foreach (var key in new[] { "bg", "panel", "line", "accent", "text" })
                if (!System.Text.RegularExpressions.Regex.IsMatch((string)palette?[key] ?? "", "^#[0-9a-fA-F]{6}$")) return;
            ink = Read("bg"); surface = Read("panel"); line = Read("line"); accent = Read("accent"); text = Read("text");
            ApplyColors();
        }
        void ResizeAddress()
        {
            var used = toolbar.Padding.Horizontal + address.Margin.Horizontal;
            foreach (Control control in toolbar.Controls) if (control != address) used += control.Width + control.Margin.Horizontal;
            address.Width = Math.Max(S(90), toolbar.ClientSize.Width - used);
        }
        void Status(string message, bool keep = false)
        {
            statusTimer.Stop();
            statusLine.Text = message;
            statusLine.Visible = message.Length > 0;
            if (!keep) statusTimer.Start();
        }

        async void StartBrowser()
        {
            try
            {
                var arguments = softwareRendering ? "--disable-gpu" : "";
                // Only for tests/app_check.py, which looks into the pages of the running app.
                if (int.TryParse(Environment.GetEnvironmentVariable("KOMANACRE_TEST_PORT"), out var port)) arguments += $" --remote-debugging-port={port}";
                var options = new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = arguments };
                environment = await CoreWebView2Environment.CreateAsync(null, Files.Browser, options);
                await library.EnsureCoreWebView2Async(environment);
            }
            catch (Exception error)
            {
                if (MessageBox.Show(this, "KomaNacre needs the Microsoft Edge WebView2 Runtime, which could not be started.\n\nOpen its download page?\n\n" + error.Message, "KomaNacre", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                    System.Diagnostics.Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
                allowClose = true;
                Close();
                return;
            }
            var core = library.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            // Only the library can see these two addresses. Websites in reader tabs cannot.
            core.SetVirtualHostNameToFolderMapping("app.komanacre.example", Path.Combine(Files.Program, "public"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.SetVirtualHostNameToFolderMapping("offline.komanacre.example", Files.Chapters, CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (s, e) => { if (!FromLibrary(e.Uri)) e.Cancel = true; };
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.WebMessageReceived += (s, e) =>
            {
                if (!FromLibrary(e.Source)) return;
                try { HandleMessage(JObject.Parse(e.TryGetWebMessageAsString())); }
                catch (Exception error) { Say("That did not work. " + error.Message); }
            };
            core.Navigate(AppOrigin + "/index.html");
            libraryReady = true;
            RestoreSession();
            sessionTimer.Start();
            if (archivesToOpen.Length > 0) { var list = archivesToOpen; archivesToOpen = new string[0]; ImportArchives(list); }
        }
        static bool FromLibrary(string url) => url.StartsWith(AppOrigin + "/", StringComparison.OrdinalIgnoreCase);

        void ToggleFullScreen()
        {
            if (!isFullScreen)
            {
                normalBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                normalState = WindowState;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = Screen.FromControl(this).Bounds;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = normalBounds;
                WindowState = normalState;
            }
            isFullScreen = !isFullScreen;
            fullScreen.Text = isFullScreen ? "Exit full" : "Full screen";
        }
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11 || (e.KeyCode == Keys.Escape && isFullScreen)) { ToggleFullScreen(); e.Handled = e.SuppressKeyPress = true; }
            base.OnKeyDown(e);
        }
        /// <summary>Called from another thread when the app is started a second time, perhaps with files.</summary>
        public void OpenRequested()
        {
            if (!IsHandleCreated) return;
            BeginInvoke((Action)(() =>
            {
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
                try
                {
                    if (!File.Exists(Files.OpenRequests)) return;
                    var files = File.ReadAllLines(Files.OpenRequests).Where(f => File.Exists(f) && Files.IsArchive(f)).ToArray();
                    File.Delete(Files.OpenRequests);
                    if (files.Length > 0) ImportArchives(files);
                }
                catch (IOException) { }
            }));
        }
        protected override async void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (allowClose || e.CloseReason == CloseReason.WindowsShutDown) { SaveSession(); return; }
            e.Cancel = true;
            if (closing) return;
            closing = true;
            sessionTimer.Stop();
            await RememberPlace(active);
            SaveSession();
            allowClose = true;
            Close();
        }
        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            worker.Dispose();
            DisposeServices();
            base.OnFormClosed(e);
        }
    }
}
