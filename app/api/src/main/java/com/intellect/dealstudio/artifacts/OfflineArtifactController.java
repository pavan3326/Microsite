package com.intellect.dealstudio.artifacts;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Unified Offline Artifact Upload endpoints (`/api/deal-studio/v1/artifacts`).
 * Lets teams upload offline-completed RFP responses, pricing sheets, meeting notes,
 * bid/no-bid decks, security packs, and signed SOWs into any pursuit workspace.
 */
@RestController
@RequestMapping(WebConfig.API + "/artifacts")
public class OfflineArtifactController {

    private final OfflineArtifactService artifacts;

    public OfflineArtifactController(OfflineArtifactService artifacts) {
        this.artifacts = artifacts;
    }

    @GetMapping("/{scopeType}/{scopeRef}")
    public List<Map<String, Object>> list(Caller c, @PathVariable String scopeType, @PathVariable String scopeRef) {
        return artifacts.list(c, scopeType, scopeRef);
    }

    @PostMapping(value = "/{scopeType}/{scopeRef}/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> upload(
            Caller c,
            @PathVariable String scopeType,
            @PathVariable String scopeRef,
            @RequestParam(value = "category", required = false) String category,
            @RequestParam(value = "title", required = false) String title,
            @RequestParam(value = "offlineNotes", required = false) String offlineNotes,
            @RequestParam("file") MultipartFile file) {
        return artifacts.upload(c, scopeType, scopeRef, category, title, offlineNotes, file);
    }

    @GetMapping("/download/{artifactId}")
    public ResponseEntity<InputStreamResource> download(Caller c, @PathVariable long artifactId) {
        OfflineArtifactService.DownloadResult dl = artifacts.download(c, artifactId);
        String encoded = URLEncoder.encode(dl.fileName(), StandardCharsets.UTF_8).replace("+", "%20");
        MediaType mt;
        try {
            mt = MediaType.parseMediaType(dl.contentType());
        } catch (Exception e) {
            mt = MediaType.APPLICATION_OCTET_STREAM;
        }
        return ResponseEntity.ok()
                .contentType(mt)
                .contentLength(dl.stream().sizeBytes())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + dl.fileName() + "\"; filename*=UTF-8''" + encoded)
                .body(new InputStreamResource(dl.stream().content()));
    }

    @DeleteMapping("/{artifactId}")
    public ResponseEntity<Void> delete(Caller c, @PathVariable long artifactId) {
        artifacts.delete(c, artifactId);
        return ResponseEntity.noContent().build();
    }
}
