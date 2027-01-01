using System;
using System.IO;
using System.Text;

namespace KomaNacre
{
    /// <summary>Where things are stored, and safe ways to read and write them.</summary>
    static class Files
    {
        public static readonly string Program = AppDomain.CurrentDomain.BaseDirectory;
        /// <summary>Everything that belongs to the reader. The uninstaller leaves it alone.</summary>
        public static readonly string Data = Environment.GetEnvironmentVariable("KOMANACRE_DATA") is string set && set.Length > 0
            ? set : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KomaNacre");
        public static readonly string Browser = Path.Combine(Data, "browser");
        public static readonly string Chapters = Path.Combine(Data, "offline");
        public static readonly string Backups = Path.Combine(Data, "KomaNacre Backups");
        public static readonly string Session = Path.Combine(Data, "reader-session.json");
        public static readonly string Graphics = Path.Combine(Data, "graphics-settings.json");
        public static readonly string Queue = Path.Combine(Data, "download-queue.json");
        public static readonly string OpenRequests = Path.Combine(Data, "open-requests.txt");

        public static string PageScript(string name) => File.ReadAllText(Path.Combine(Program, "page", name));

        /// <summary>A crash or power cut leaves either the old or the new version, never half.</summary>
        public static void WriteSafely(string path, string text)
        {
            var temporary = path + ".new";
            File.WriteAllText(temporary, text, new UTF8Encoding(false));
            if (File.Exists(path)) File.Replace(temporary, path, null); else File.Move(temporary, path);
        }

        public static void DeleteFolder(string path)
        {
            try { if (Directory.Exists(path)) Directory.Delete(path, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }

        public static bool IsArchive(string path)
        {
            var extension = Path.GetExtension(path).ToLowerInvariant();
            return extension == ".cbz" || extension == ".zip";
        }

        public static Uri WebAddress(string value) =>
            Uri.TryCreate(value ?? "", UriKind.Absolute, out var uri) && (uri.Scheme == "https" || uri.Scheme == "http") ? uri : null;

        public static string SafeName(string text)
        {
            var name = text ?? "";
            foreach (var character in Path.GetInvalidFileNameChars()) name = name.Replace(character, ' ');
            name = name.Trim().TrimEnd('.');
            return name.Length == 0 ? "Chapter" : name.Substring(0, Math.Min(120, name.Length));
        }

        public static long UnixTime => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

        /// <summary>The type of an image by its first bytes, or null. The name or header a website gives is not trusted.</summary>
        public static string ImageExtension(byte[] bytes)
        {
            if (bytes == null || bytes.Length < 16) return null;
            if (bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) return "jpg";
            var head = Encoding.ASCII.GetString(bytes, 0, 12);
            if (bytes[0] == 0x89 && head.Substring(1, 3) == "PNG") return "png";
            if (head.StartsWith("GIF8", StringComparison.Ordinal)) return "gif";
            if (head.StartsWith("RIFF", StringComparison.Ordinal) && head.EndsWith("WEBP", StringComparison.Ordinal)) return "webp";
            if (head.Substring(4, 4) == "ftyp" && (head.Substring(8, 4) == "avif" || head.Substring(8, 4) == "avis")) return "avif";
            return null;
        }
    }
}
