package pl.czaspracy;

import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.TimeZone;

/** Widżet liczy dokładnie tak samo jak aplikacja (przypadki z test/parity.gen.js). */
public class ParityTest {
    @Test
    public void widgetMatchesApp() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Warsaw"));
        Path p = Paths.get("../test/out/parity.json");
        assertTrue("Brak " + p.toAbsolutePath() + " – najpierw: node test/parity.gen.js", Files.exists(p));
        List<String> errs = Parity.check(new String(Files.readAllBytes(p), StandardCharsets.UTF_8));
        assertTrue(errs.size() + " różnic:\n" + String.join("\n", errs.subList(0, Math.min(25, errs.size()))), errs.isEmpty());
    }
}
