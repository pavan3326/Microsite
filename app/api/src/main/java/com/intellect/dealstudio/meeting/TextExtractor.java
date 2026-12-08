package com.intellect.dealstudio.meeting;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.springframework.stereotype.Component;

import com.intellect.dealstudio.common.ApiException;
import com.intellect.dealstudio.common.ErrorCode;

/**
 * Reads the text out of an uploaded minutes file: Word (.docx) through POI, PDF through PDFBox, plain text and
 * WebVTT call transcripts directly. The file type is decided from the name and confirmed from the content, so a
 * renamed file is refused rather than misread.
 */
@Component
public class TextExtractor {

    public enum Kind { DOCX, PDF, TXT, VTT }

    static final long MAX_BYTES = 10L * 1024 * 1024;
    private static final Pattern VTT_TIMING = Pattern.compile("^\\d{1,2}:\\d{2}(:\\d{2})?[.,]\\d{3}\\s+-->.*");
    private static final Pattern VTT_VOICE = Pattern.compile("<v(?:\\.[^ >]+)?\\s+([^>]+)>");
    private static final Pattern TAG = Pattern.compile("<[^>]+>");

    /** The kind of file, from its name, checked against its first bytes. Refuses anything else with 422. */
    public Kind kindOf(String fileName, byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new ApiException(ErrorCode.VAL_REQ, "The file is empty.", "document");
        }
        if (bytes.length > MAX_BYTES) {
            throw new ApiException(ErrorCode.VAL_RANGE, "Minutes files can be up to 10 MB.", "document");
        }
        String name = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT).strip();
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1) : "";
        Kind kind = switch (ext) {
            case "docx" -> Kind.DOCX;
            case "pdf" -> Kind.PDF;
            case "txt" -> Kind.TXT;
            case "vtt" -> Kind.VTT;
            default -> throw new ApiException(ErrorCode.VAL_FMT,
                    "Upload minutes as Word (.docx), PDF, text (.txt) or a call transcript (.vtt).", "document");
        };
        boolean contentMatches = switch (kind) {
            case DOCX -> startsWith(bytes, new byte[] {'P', 'K', 3, 4});
            case PDF -> startsWith(bytes, "%PDF".getBytes(StandardCharsets.US_ASCII));
            case TXT -> utf8(bytes) != null;
            case VTT -> {
                String t = utf8(bytes);
                yield t != null && stripBom(t).startsWith("WEBVTT");
            }
        };
        if (!contentMatches) {
            throw new ApiException(ErrorCode.VAL_FMT, "The file's content is not a " + ext + " file. Upload the original.", "document");
        }
        return kind;
    }

    public MinutesText extract(Kind kind, byte[] bytes) {
        try {
            return switch (kind) {
                case DOCX -> docx(bytes);
                case PDF -> pdf(bytes);
                case TXT -> plain(stripBom(utf8(bytes)));
                case VTT -> vtt(stripBom(utf8(bytes)));
            };
        } catch (IOException | RuntimeException e) {
            if (e instanceof ApiException a) {
                throw a;
            }
            throw new ApiException(ErrorCode.VAL_FMT, "The file could not be read. It may be damaged or password protected.", "document");
        }
    }

    /** Typed minutes go through the same reader as a text file. */
    public MinutesText typed(String text) {
        return plain(text);
    }

    private static MinutesText docx(byte[] bytes) throws IOException {
        List<MinutesText.Line> out = new ArrayList<>();
        int n = 0;
        int table = 0;
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            for (IBodyElement el : doc.getBodyElements()) {
                if (el instanceof XWPFParagraph p) {
                    out.add(MinutesText.Line.text(++n, p.getText()));
                } else if (el instanceof XWPFTable t) {
                    table++;
                    for (XWPFTableRow row : t.getRows()) {
                        List<String> cells = new ArrayList<>();
                        for (XWPFTableCell c : row.getTableCells()) {
                            cells.add(c.getText().strip());
                        }
                        out.add(new MinutesText.Line(++n, String.join(" | ", cells), List.copyOf(cells), table));
                    }
                }
            }
        }
        return new MinutesText(out);
    }

    private static MinutesText pdf(byte[] bytes) throws IOException {
        try (PDDocument doc = Loader.loadPDF(bytes)) {
            PDFTextStripper s = new PDFTextStripper();
            s.setSortByPosition(true);
            return plain(s.getText(doc));
        }
    }

    /** Plain text. A line with two or more pipes, or a tab, is a table row; consecutive rows form one table. */
    static MinutesText plain(String text) {
        List<MinutesText.Line> out = new ArrayList<>();
        String[] lines = text.split("\\r?\\n", -1);
        int table = 0;
        boolean inTable = false;
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i];
            List<String> cells = cells(l);
            if (cells != null) {
                if (cells.stream().allMatch(c -> c.matches("[-:\\s]*"))) {
                    continue; // a markdown separator row: | --- | --- |
                }
                if (!inTable) {
                    table++;
                    inTable = true;
                }
                out.add(new MinutesText.Line(i + 1, l, cells, table));
            } else {
                inTable = false;
                out.add(MinutesText.Line.text(i + 1, l));
            }
        }
        return new MinutesText(out);
    }

    private static List<String> cells(String line) {
        String t = line.strip();
        if (t.chars().filter(ch -> ch == '|').count() >= 2) {
            if (t.startsWith("|")) {
                t = t.substring(1);
            }
            if (t.endsWith("|")) {
                t = t.substring(0, t.length() - 1);
            }
            return Arrays.stream(t.split("\\|", -1)).map(String::strip).toList();
        }
        if (t.contains("\t")) {
            // A tab between words, not an indent: a line indented with a tab is still a plain line.
            List<String> cells = Arrays.stream(t.split("\t+")).map(String::strip).toList();
            return cells.size() >= 2 ? cells : null;
        }
        return null;
    }

    /**
     * A WebVTT transcript: the header, cue numbers and timings are dropped; each spoken line keeps its line number
     * in the file, with the speaker in front when the transcript names one ({@code <v Asha Rao>}).
     */
    static MinutesText vtt(String text) {
        List<MinutesText.Line> out = new ArrayList<>();
        String[] lines = text.split("\\r?\\n", -1);
        boolean header = true;
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i].strip();
            if (header) {
                if (l.isEmpty()) {
                    header = false;
                }
                continue;
            }
            if (l.isEmpty() || VTT_TIMING.matcher(l).matches() || l.matches("\\d+") || l.startsWith("NOTE")) {
                continue;
            }
            var v = VTT_VOICE.matcher(l);
            String spoken = v.find() ? v.group(1).strip() + ": " + TAG.matcher(l.substring(v.end())).replaceAll("").strip()
                    : TAG.matcher(l).replaceAll("").strip();
            out.add(MinutesText.Line.text(i + 1, spoken));
        }
        return new MinutesText(out);
    }

    private static boolean startsWith(byte[] b, byte[] prefix) {
        if (b.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (b[i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    /** The bytes as UTF-8, or null when they are not valid UTF-8 text (or contain NUL bytes). */
    private static String utf8(byte[] b) {
        try {
            String s = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
            return s.indexOf('\0') >= 0 ? null : s;
        } catch (CharacterCodingException e) {
            return null;
        }
    }

    private static String stripBom(String s) {
        return s != null && s.startsWith("﻿") ? s.substring(1) : s;
    }
}
