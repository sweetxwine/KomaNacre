using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace KomaNacre
{
    static class Program
    {
        const string OpenSignal = "KomaNacre.Open";

        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var archives = args.Where(a => File.Exists(a) && Files.IsArchive(a)).Select(Path.GetFullPath).ToArray();
            // The installer looks for this name to know whether the app is running.
            using (var mutex = new Mutex(true, "KomaNacre.App", out var first))
            {
                try
                {
                    Directory.CreateDirectory(Files.Data);
                    if (!first)
                    {
                        File.AppendAllLines(Files.OpenRequests, archives);
                        if (EventWaitHandle.TryOpenExisting(OpenSignal, out var running)) using (running) running.Set();
                        return 0;
                    }
                    using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, OpenSignal))
                    using (var form = new MainForm(archives, args.Contains("--software-rendering")))
                    {
                        var wait = ThreadPool.RegisterWaitForSingleObject(signal, (state, timedOut) => form.OpenRequested(), null, Timeout.Infinite, false);
                        Application.Run(form);
                        wait.Unregister(null);
                    }
                    return 0;
                }
                catch (Exception error)
                {
                    MessageBox.Show("KomaNacre could not start.\n\n" + error.Message, "KomaNacre", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return 1;
                }
            }
        }
    }
}
