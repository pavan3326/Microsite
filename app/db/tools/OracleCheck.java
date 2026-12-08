import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Read-only evidence for an Oracle migration: who we are connected as, which objects exist in MICROSITE, and which
 * objects anyone created after a start time. Reads the data dictionary only; touches no other schema's data.
 *
 * Usage (single-file launch):
 *   java -cp ojdbc11.jar OracleCheck.java start               prints the database time to use as the start
 *   java -cp ojdbc11.jar OracleCheck.java objects             MICROSITE object counts by type
 *   java -cp ojdbc11.jar OracleCheck.java since "<start>"     objects created since start, MICROSITE and others
 *   java -cp ojdbc11.jar OracleCheck.java rows                row counts of the Deal Studio tables in MICROSITE
 *   java -cp ojdbc11.jar OracleCheck.java auditguard          tries to change one MICROSITE audit row; expects the
 *                                                             insert-only trigger to refuse, and rolls back
 *
 * The connection comes from DEALSTUDIO_DB_URL, DEALSTUDIO_DB_USER, DEALSTUDIO_DB_PASSWORD (environment, or the
 * secrets file in DEALSTUDIO_SECRETS_FILE, default D:/WealthForce-Local/runtime/secrets/local.env). Values are never printed.
 */
public class OracleCheck {

    static final List<String> KEYS = List.of("DEALSTUDIO_DB_URL", "DEALSTUDIO_DB_USER", "DEALSTUDIO_DB_PASSWORD");

    public static void main(String[] args) throws Exception {
        Map<String, String> c = credentials();
        try (Connection db = DriverManager.getConnection(c.get("DEALSTUDIO_DB_URL"), c.get("DEALSTUDIO_DB_USER"),
                c.get("DEALSTUDIO_DB_PASSWORD"))) {
            boolean guard = args.length > 0 && args[0].equals("auditguard");
            db.setAutoCommit(false);
            db.setReadOnly(!guard);
            print(db, "SELECT USER AS CONNECTED_AS, SYS_CONTEXT('USERENV','CURRENT_SCHEMA') AS CURRENT_SCHEMA,"
                    + " (SELECT BANNER FROM V$VERSION WHERE ROWNUM = 1) AS VERSION FROM DUAL");
            switch (args.length == 0 ? "" : args[0]) {
                case "start" -> print(db, "SELECT TO_CHAR(SYSDATE, 'YYYY-MM-DD HH24:MI:SS') AS DB_NOW FROM DUAL");
                case "objects" -> {
                    print(db, "SELECT OBJECT_TYPE, COUNT(*) AS N FROM ALL_OBJECTS WHERE OWNER = 'MICROSITE'"
                            + " GROUP BY OBJECT_TYPE ORDER BY OBJECT_TYPE");
                    print(db, "SELECT COUNT(*) AS DS_OBJECTS FROM ALL_OBJECTS WHERE OWNER = 'MICROSITE'"
                            + " AND (OBJECT_NAME LIKE 'DS\\_%' ESCAPE '\\' OR OBJECT_NAME = 'flyway_schema_history')");
                }
                case "since" -> {
                    String start = args[1];
                    print(db, "SELECT OBJECT_TYPE, COUNT(*) AS N FROM ALL_OBJECTS WHERE OWNER = 'MICROSITE' AND CREATED >= "
                            + "TO_DATE(?, 'YYYY-MM-DD HH24:MI:SS') GROUP BY OBJECT_TYPE ORDER BY OBJECT_TYPE", start);
                    print(db, "SELECT OWNER, OBJECT_TYPE, COUNT(*) AS N FROM DBA_OBJECTS WHERE OWNER <> 'MICROSITE' AND CREATED >= "
                            + "TO_DATE(?, 'YYYY-MM-DD HH24:MI:SS') GROUP BY OWNER, OBJECT_TYPE ORDER BY OWNER", start);
                }
                case "rows" -> {
                    try (PreparedStatement ps = db.prepareStatement("SELECT TABLE_NAME FROM ALL_TABLES WHERE OWNER = 'MICROSITE'"
                            + " AND (TABLE_NAME LIKE 'DS\\_%' ESCAPE '\\' OR TABLE_NAME = 'flyway_schema_history') ORDER BY TABLE_NAME");
                         ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            String t = rs.getString(1);
                            try (PreparedStatement q = db.prepareStatement("SELECT COUNT(*) FROM MICROSITE.\"" + t + "\"");
                                 ResultSet r = q.executeQuery()) {
                                r.next();
                                System.out.printf("  %-32s %d%n", t, r.getLong(1));
                            }
                        }
                    }
                    print(db, "SELECT \"version\", \"description\", \"success\" FROM MICROSITE.\"flyway_schema_history\""
                            + " ORDER BY \"installed_rank\"");
                }
                case "auditguard" -> {
                    try (PreparedStatement ps = db.prepareStatement(
                            "UPDATE MICROSITE.DS_AUD_EVENT SET ACTION = ACTION WHERE ROWNUM = 1")) {
                        ps.executeUpdate();
                        System.out.println("  NOT REFUSED: the audit row could be changed");
                    } catch (java.sql.SQLException e) {
                        System.out.println("  refused as expected: ORA-" + e.getErrorCode() + " " + e.getMessage().lines().findFirst().orElse(""));
                    } finally {
                        db.rollback();
                    }
                }
                default -> System.out.println("say start, objects, since <start>, rows or auditguard");
            }
        }
    }

    static void print(Connection db, String sql, Object... params) throws Exception {
        try (PreparedStatement ps = db.prepareStatement(sql)) {
            for (int i = 0; i < params.length; i++) {
                ps.setObject(i + 1, params[i]);
            }
            try (ResultSet rs = ps.executeQuery()) {
                int n = rs.getMetaData().getColumnCount();
                StringBuilder head = new StringBuilder("  ");
                for (int i = 1; i <= n; i++) {
                    head.append(String.format("%-28s", rs.getMetaData().getColumnLabel(i)));
                }
                System.out.println(head);
                int rows = 0;
                while (rs.next()) {
                    StringBuilder line = new StringBuilder("  ");
                    for (int i = 1; i <= n; i++) {
                        Object v = rs.getObject(i);
                        line.append(String.format("%-28s", v instanceof Timestamp t ? t.toString() : v));
                    }
                    System.out.println(line);
                    rows++;
                }
                if (rows == 0) {
                    System.out.println("  (no rows)");
                }
            }
        }
    }

    static Map<String, String> credentials() throws Exception {
        Map<String, String> out = new HashMap<>();
        for (String k : KEYS) {
            if (System.getenv(k) != null && !System.getenv(k).isBlank()) {
                out.put(k, System.getenv(k));
            }
        }
        String file = System.getenv().getOrDefault("DEALSTUDIO_SECRETS_FILE", "D:/WealthForce-Local/runtime/secrets/local.env");
        Path p = Path.of(file);
        if (out.size() < KEYS.size() && Files.isRegularFile(p)) {
            for (String raw : Files.readAllLines(p)) {
                String line = raw.strip();
                if (line.startsWith("export ")) {
                    line = line.substring(7).strip();
                }
                int eq = line.indexOf('=');
                if (eq < 1 || line.startsWith("#")) {
                    continue;
                }
                String k = line.substring(0, eq).strip();
                String v = line.substring(eq + 1).strip();
                if (v.length() >= 2 && (v.startsWith("\"") && v.endsWith("\"") || v.startsWith("'") && v.endsWith("'"))) {
                    v = v.substring(1, v.length() - 1);
                }
                if (KEYS.contains(k)) {
                    out.putIfAbsent(k, v);
                }
            }
        }
        for (String k : KEYS) {
            if (!out.containsKey(k)) {
                throw new IllegalStateException(k + " not found in the environment or the secrets file");
            }
        }
        return out;
    }
}
