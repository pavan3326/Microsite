package com.intellect.dealstudio.meeting;

import java.util.List;

/**
 * Minutes as numbered lines, whatever file they came from. {@code number} is the source line the reader cites:
 * the paragraph or table row in a Word file, the text line in a PDF, text file or transcript.
 * {@code cells} is set for a table row (a Word table, or a text line split by pipes or tabs); null otherwise.
 * {@code table} numbers the table a row belongs to, so the reader knows where one table ends.
 */
public record MinutesText(List<Line> lines) {

    public record Line(int number, String text, List<String> cells, int table) {

        public static Line text(int number, String text) {
            return new Line(number, text, null, 0);
        }

        public boolean isRow() {
            return cells != null;
        }
    }
}
