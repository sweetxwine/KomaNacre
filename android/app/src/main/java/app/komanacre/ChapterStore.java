package app.komanacre;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Saved chapters, in the same format as on Windows: a folder with the pages and a chapter.json. */
final class ChapterStore {
    static final long MAX_PAGE = 60L << 20, MAX_CHAPTER = 2L << 30;
    final File root;
    private final Map<String, JSONObject> index = new LinkedHashMap<>();

    /** A chapter whose pages are being written. It is invisible to the library until it is kept. */
    final class Draft {
        final String id = UUID.randomUUID().toString().replace("-", "");
        final File folder = new File(root, ".partial-" + id);
        final JSONArray pages = new JSONArray();
        long bytes;
        int missing;
        Draft() throws IOException { if (!folder.mkdirs()) throw new IOException("There is no room for new files."); }

        /** Pages get our own names, so nothing outside decides where a file is written. */
        boolean add(byte[] data, int width, int height) throws IOException, JSONException {
            String extension = imageExtension(data);
            if (extension == null) return false;
            if (bytes + data.length > MAX_CHAPTER) throw new IOException("This chapter is larger than 2 GB.");
            String name = String.format(Locale.ROOT, "%03d.%s", pages.length() + 1, extension);
            try (OutputStream out = new FileOutputStream(new File(folder, name))) { out.write(data); }
            pages.put(new JSONObject().put("file", name).put("width", width).put("height", height));
            bytes += data.length;
            return true;
        }
        void discard() { deleteFolder(folder); }
    }

    ChapterStore(File root) {
        this.root = root;
        root.mkdirs();
        File[] folders = root.listFiles(File::isDirectory);
        if (folders == null) return;
        for (File folder : folders) {
            String name = folder.getName();
            // A .partial folder is a save that was cut off when the app last closed.
            if (name.startsWith(".partial-")) deleteFolder(folder);
            else if (isId(name)) read(name);
        }
    }
    static boolean isId(String id) { return id != null && id.matches("[0-9a-f]{32}"); }

    private void read(String id) {
        try (InputStream in = new FileInputStream(new File(new File(root, id), "chapter.json"))) {
            JSONObject chapter = new JSONObject(new String(readAll(in, 32 << 20), StandardCharsets.UTF_8));
            if (id.equals(chapter.optString("id"))) index.put(id, chapter);
        } catch (IOException | JSONException ignored) { }
    }
    synchronized boolean has(String url) {
        for (JSONObject chapter : index.values()) if (chapter.optString("url").equals(url)) return true;
        return false;
    }
    synchronized JSONArray list() { return new JSONArray(index.values()); }
    Draft newDraft() throws IOException { return new Draft(); }

    /** Gives a finished draft its final name, in place of an earlier copy of the same page. */
    synchronized void keep(Draft draft, JSONObject details) throws IOException, JSONException {
        String url = details.optString("url");
        List<String> earlier = new ArrayList<>();
        if (!url.isEmpty()) for (JSONObject chapter : index.values()) if (chapter.optString("url").equals(url)) earlier.add(chapter.optString("id"));
        JSONObject chapter = new JSONObject().put("version", 1).put("id", draft.id).put("title", details.optString("title")).put("series", details.optString("series"))
                .put("chapter", details.isNull("number") ? JSONObject.NULL : details.get("number")).put("titleId", details.optString("titleId")).put("contextTitleId", details.optString("contextTitleId"))
                .put("site", details.optString("site")).put("url", url).put("savedAt", System.currentTimeMillis()).put("bytes", draft.bytes).put("missing", draft.missing).put("pages", draft.pages);
        writeSafely(new File(draft.folder, "chapter.json"), chapter.toString());
        if (!draft.folder.renameTo(new File(root, draft.id))) throw new IOException("The chapter could not be stored.");
        index.put(draft.id, chapter);
        for (String old : earlier) delete(old);
    }
    synchronized void delete(String id) {
        if (!isId(id)) return;
        deleteFolder(new File(root, id));
        index.remove(id);
    }
    synchronized void update(JSONObject message) throws IOException, JSONException {
        String id = message.optString("id");
        JSONObject chapter = index.get(id);
        if (chapter == null) return;
        String title = clip(message.optString("title"), 200);
        if (!title.isEmpty()) chapter.put("title", title);
        chapter.put("series", clip(message.optString("series"), 100)).put("titleId", message.optString("titleId")).put("chapter", message.isNull("chapter") ? JSONObject.NULL : message.get("chapter"));
        writeSafely(new File(new File(root, id), "chapter.json"), chapter.toString());
    }
    private static String clip(String value, int length) { value = value.trim(); return value.substring(0, Math.min(length, value.length())); }

    void importArchive(File archive, String name) throws IOException, JSONException {
        try (ZipFile zip = new ZipFile(archive)) {
            List<ZipEntry> entries = new ArrayList<>();
            zip.stream().filter(e -> e.getName().matches("(?i).*\\.(jpe?g|png|webp|gif|avif)") && !e.getName().matches("(.*/)?(__MACOSX/.*|\\..*)")).forEach(entries::add);
            entries.sort(Comparator.comparing(e -> sortKey(e.getName())));
            if (entries.isEmpty()) throw new IOException("It has no pages in it.");
            if (entries.size() > 2000) throw new IOException("It has more than 2,000 pages.");
            Draft draft = newDraft();
            try {
                for (ZipEntry entry : entries) try (InputStream in = zip.getInputStream(entry)) { draft.add(readAll(in, MAX_PAGE), 0, 0); }
                if (draft.pages.length() == 0) throw new IOException("It has no readable pages in it.");
                keep(draft, new JSONObject().put("title", name.replaceFirst("(?i)\\.(cbz|zip)$", "")));
            } finally { draft.discard(); }
        }
    }
    private static String sortKey(String name) {
        Matcher digits = Pattern.compile("\\d+").matcher(name.toLowerCase(Locale.ROOT));
        StringBuffer key = new StringBuffer();
        while (digits.find()) digits.appendReplacement(key, "000000000000".substring(Math.min(12, digits.group().length())) + digits.group());
        return digits.appendTail(key).toString();
    }
    void exportArchive(String id, OutputStream target) throws IOException, JSONException {
        JSONObject chapter;
        synchronized (this) { chapter = index.get(id); }
        if (chapter == null) throw new IOException("The chapter is no longer here.");
        try (ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(target))) {
            zip.setLevel(Deflater.NO_COMPRESSION);
            JSONArray pages = chapter.getJSONArray("pages");
            for (int i = 0; i < pages.length(); i++) {
                String file = pages.getJSONObject(i).getString("file");
                if (!file.matches("\\d{3,4}\\.[a-z]{3,4}")) continue;
                zip.putNextEntry(new ZipEntry(file));
                try (InputStream in = new FileInputStream(new File(new File(root, id), file))) { copy(in, zip); }
                zip.closeEntry();
            }
        }
    }

    // --- Files ---
    /** The type of an image by its first bytes, or null. The name or header a website gives is not trusted. */
    static String imageExtension(byte[] b) {
        if (b == null || b.length < 16) return null;
        if ((b[0] & 255) == 0xFF && (b[1] & 255) == 0xD8 && (b[2] & 255) == 0xFF) return "jpg";
        String head = new String(b, 0, 12, StandardCharsets.ISO_8859_1);
        if ((b[0] & 255) == 0x89 && head.startsWith("PNG", 1)) return "png";
        if (head.startsWith("GIF8")) return "gif";
        if (head.startsWith("RIFF") && head.endsWith("WEBP")) return "webp";
        if (head.startsWith("ftypavif", 4) || head.startsWith("ftypavis", 4)) return "avif";
        return null;
    }
    static byte[] readAll(InputStream in, long limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) {
            out.write(buffer, 0, n);
            if (out.size() > limit) throw new IOException("A file is too large.");
        }
        return out.toByteArray();
    }
    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
    }
    /** A crash leaves either the old or the new version, never half. */
    static void writeSafely(File file, String text) throws IOException {
        File temporary = new File(file.getPath() + ".new");
        try (FileOutputStream out = new FileOutputStream(temporary)) { out.write(text.getBytes(StandardCharsets.UTF_8)); out.getFD().sync(); }
        if (!temporary.renameTo(file)) throw new IOException("A file could not be written.");
    }
    static void deleteFolder(File folder) {
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) if (file.isDirectory()) deleteFolder(file); else file.delete();
        folder.delete();
    }
}
