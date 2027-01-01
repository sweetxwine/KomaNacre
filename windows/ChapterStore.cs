using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace KomaNacre
{
    /// <summary>A chapter whose pages are being written. It is invisible to the library until it is kept.</summary>
    sealed class Draft
    {
        public readonly string Id = Guid.NewGuid().ToString("N");
        public readonly string Folder;
        public readonly JArray Pages = new JArray();
        public long Bytes;
        public int Missing;
        public Draft(string root) { Folder = Path.Combine(root, ".partial-" + Id); Directory.CreateDirectory(Folder); }

        /// <summary>Pages get our own names, so nothing outside decides where a file is written.</summary>
        public bool Add(byte[] data, int width, int height)
        {
            var extension = Files.ImageExtension(data);
            if (extension == null) return false;
            if (Bytes + data.Length > ChapterStore.MaxChapter) throw new InvalidDataException("This chapter is larger than 2 GB.");
            var name = $"{Pages.Count + 1:D3}.{extension}";
            File.WriteAllBytes(Path.Combine(Folder, name), data);
            Pages.Add(new JObject { ["file"] = name, ["width"] = width, ["height"] = height });
            Bytes += data.Length;
            return true;
        }
    }

    /// <summary>Saved chapters. Each one is a folder that holds its pages and a chapter.json.</summary>
    sealed class ChapterStore
    {
        public const long MaxPage = 60L << 20, MaxChapter = 2L << 30;
        readonly string root;
        readonly Dictionary<string, JObject> index = new Dictionary<string, JObject>();
        public ChapterStore(string root)
        {
            this.root = root;
            Directory.CreateDirectory(root);
            foreach (var folder in Directory.GetDirectories(root))
            {
                var name = Path.GetFileName(folder);
                // A .partial folder is a save that was cut off when the app last closed.
                if (Regex.IsMatch(name, @"^\.partial-[0-9a-f]{32}\z")) Files.DeleteFolder(folder);
                else if (IsId(name)) Read(name);
            }
        }
        static bool IsId(string id) => id != null && Regex.IsMatch(id, @"^[0-9a-f]{32}\z");
        public bool Has(string url) => index.Values.Any(c => (string)c["url"] == url);
        public JArray List() => new JArray(index.Values);
        public Draft NewDraft() => new Draft(root);

        void Read(string id)
        {
            try
            {
                var chapter = JObject.Parse(File.ReadAllText(Path.Combine(root, id, "chapter.json")));
                if ((string)chapter["id"] == id) index[id] = chapter;
            }
            catch (Exception e) when (e is IOException || e is JsonException || e is UnauthorizedAccessException) { }
        }

        /// <summary>Gives a finished draft its final name, in place of an earlier copy of the same page.</summary>
        public void Keep(Draft draft, JObject details)
        {
            var url = (string)details["url"] ?? "";
            var earlier = url.Length == 0 ? null : index.Values.Where(c => (string)c["url"] == url).Select(c => (string)c["id"]).ToArray();
            var chapter = new JObject
            {
                ["version"] = 1, ["id"] = draft.Id, ["title"] = (string)details["title"] ?? "", ["series"] = (string)details["series"] ?? "", ["chapter"] = details["number"] ?? JValue.CreateNull(),
                ["titleId"] = (string)details["titleId"] ?? "", ["contextTitleId"] = (string)details["contextTitleId"] ?? "", ["site"] = (string)details["site"] ?? "", ["url"] = url,
                ["savedAt"] = Files.UnixTime, ["bytes"] = draft.Bytes, ["missing"] = draft.Missing, ["pages"] = draft.Pages
            };
            Files.WriteSafely(Path.Combine(draft.Folder, "chapter.json"), chapter.ToString(Formatting.None));
            Directory.Move(draft.Folder, Path.Combine(root, draft.Id));
            index[draft.Id] = chapter;
            foreach (var old in earlier ?? new string[0]) Delete(old);
        }
        public void Delete(string id)
        {
            if (!IsId(id)) return;
            var folder = Path.Combine(root, id);
            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            index.Remove(id);
        }
        public void Update(JObject message)
        {
            var id = (string)message["id"];
            if (!IsId(id) || !index.TryGetValue(id, out var chapter)) return;
            string Clip(string value, int length) { value = (value ?? "").Trim(); return value.Substring(0, Math.Min(length, value.Length)); }
            var title = Clip((string)message["title"], 200);
            if (title.Length > 0) chapter["title"] = title;
            chapter["series"] = Clip((string)message["series"], 100);
            chapter["titleId"] = (string)message["titleId"] ?? "";
            chapter["chapter"] = message["chapter"] ?? JValue.CreateNull();
            Files.WriteSafely(Path.Combine(root, id, "chapter.json"), chapter.ToString(Formatting.None));
        }

        public void Import(string path)
        {
            using (var archive = ZipFile.OpenRead(path))
            {
                var entries = archive.Entries
                    .Where(e => Regex.IsMatch(e.Name, @"\.(jpe?g|png|webp|gif|avif)$", RegexOptions.IgnoreCase) && !Regex.IsMatch(e.FullName, @"(^|/)(__MACOSX/|\.)"))
                    .OrderBy(e => Regex.Replace(e.FullName.ToLowerInvariant(), @"\d+", m => m.Value.PadLeft(12, '0')), StringComparer.Ordinal).ToArray();
                if (entries.Length == 0) throw new InvalidDataException("It has no pages in it.");
                if (entries.Length > 2000) throw new InvalidDataException("It has more than 2,000 pages.");
                var draft = NewDraft();
                try
                {
                    foreach (var entry in entries)
                    {
                        if (entry.Length > MaxPage) throw new InvalidDataException("One of its pages is larger than 60 MB.");
                        using (var stream = entry.Open()) using (var memory = new MemoryStream()) { stream.CopyTo(memory); draft.Add(memory.ToArray(), 0, 0); }
                    }
                    if (draft.Pages.Count == 0) throw new InvalidDataException("It has no readable pages in it.");
                    Keep(draft, new JObject { ["title"] = Path.GetFileNameWithoutExtension(path) });
                }
                finally { Files.DeleteFolder(draft.Folder); }
            }
        }
        public void Export(string id, string target)
        {
            if (!IsId(id) || !index.TryGetValue(id, out var chapter)) return;
            var temporary = target + ".new";
            using (var stream = File.Create(temporary))
            using (var archive = new ZipArchive(stream, ZipArchiveMode.Create))
                foreach (var page in chapter["pages"])
                {
                    var file = (string)page["file"];
                    if (Regex.IsMatch(file ?? "", @"^\d{3,4}\.[a-z]{3,4}\z")) archive.CreateEntryFromFile(Path.Combine(root, id, file), file, CompressionLevel.NoCompression);
                }
            if (File.Exists(target)) File.Delete(target);
            File.Move(temporary, target);
        }

        /// <summary>Copies chapters from an older copy of the app. Runs away from the window; call Add with the result.</summary>
        public List<JObject> CopyFrom(string folder, Action<int> progress)
        {
            var copied = new List<JObject>();
            foreach (var source in Directory.GetDirectories(folder))
            {
                var id = Path.GetFileName(source);
                if (!IsId(id) || Directory.Exists(Path.Combine(root, id))) continue;
                var partial = Path.Combine(root, ".partial-" + id);
                try
                {
                    var chapter = JObject.Parse(File.ReadAllText(Path.Combine(source, "chapter.json")));
                    if ((string)chapter["id"] != id) continue;
                    Directory.CreateDirectory(partial);
                    foreach (var file in Directory.GetFiles(source)) File.Copy(file, Path.Combine(partial, Path.GetFileName(file)), true);
                    Directory.Move(partial, Path.Combine(root, id));
                    copied.Add(chapter);
                    progress(copied.Count);
                }
                catch (Exception e) when (e is IOException || e is JsonException || e is UnauthorizedAccessException) { }
                finally { Files.DeleteFolder(partial); }
            }
            return copied;
        }
        public void Add(IEnumerable<JObject> chapters) { foreach (var chapter in chapters) index[(string)chapter["id"]] = chapter; }
    }
}
