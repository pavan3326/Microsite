package com.intellect.dealstudio.room;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.InvalidMediaTypeException;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import com.intellect.dealstudio.config.WebConfig;

/** The deal room pages served from the workflow document. The rest of the room is {@link RoomController}. */
@RestController
@RequestMapping(WebConfig.API + "/rooms")
public class RoomWorkspaceController {
    private final RoomWorkspaceService service;

    public RoomWorkspaceController(RoomWorkspaceService service) {
        this.service = service;
    }

    @ExceptionHandler(RoomRefusal.class)
    public ResponseEntity<ProblemDetail> refused(RoomRefusal e, HttpServletRequest req) {
        return e.toResponse(req.getRequestURI());
    }


    @GetMapping("/{roomId}/capabilities")
    public Map<String, Object> capabilities(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getCapabilities(roomId, authorization);
    }

    @GetMapping("/{roomId}/brand")
    public ResponseEntity<Map<String, Object>> brand(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getBrand(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PutMapping("/{roomId}/brand")
    public ResponseEntity<Map<String, Object>> updateBrand(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.updateBrand(roomId, authorization, match, body);
        return ResponseEntity.ok().eTag(text(result.get("version"))).body(result);
    }

    @GetMapping("/{roomId}/infrastructure")
    public ResponseEntity<Map<String, Object>> infrastructure(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getInfrastructure(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PutMapping("/{roomId}/infrastructure")
    public ResponseEntity<Map<String, Object>> updateInfrastructure(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        Map<String, Object> result = service.updateInfrastructure(roomId, authorization, match, body);
        return ResponseEntity.ok().eTag(text(result.get("version"))).body(result);
    }

    @GetMapping("/{roomId}/documents")
    public Map<String, Object> documents(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getDocuments(roomId, authorization);
    }

    @PostMapping("/{roomId}/documents/nda/actions/accept")
    public Map<String, Object> acceptNda(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        return service.acceptNda(roomId, authorization, match, body);
    }

    @GetMapping("/{roomId}/documents/{docId}/content")
    public ResponseEntity<StreamingResponseBody> streamDocument(@PathVariable String roomId, @PathVariable String docId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        RoomWorkspaceService.DocumentStream stream = service.openDocumentDownload(roomId, docId, authorization);
        MediaType mediaType;
        try {
            mediaType = MediaType.parseMediaType(stream.mimeType());
        } catch (InvalidMediaTypeException e) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(stream.fileName(), StandardCharsets.UTF_8)
                .build();
        StreamingResponseBody body = out -> {
            try (stream) {
                stream.content().transferTo(out);
            }
        };
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(mediaType)
                .contentLength(stream.sizeBytes())
                .body(body);
    }

    @PostMapping("/{roomId}/documents/{docId}/actions/download")
    public Map<String, Object> downloadDocument(@PathVariable String roomId, @PathVariable String docId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.downloadDocument(roomId, docId, authorization);
    }

    @GetMapping("/{roomId}/proposal")
    public ResponseEntity<Map<String, Object>> proposal(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Map<String, Object> body = service.getProposal(roomId, authorization);
        return ResponseEntity.ok().eTag(text(body.get("version"))).body(body);
    }

    @PostMapping("/{roomId}/proposal/actions/request-change")
    public Map<String, Object> requestChange(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match, @RequestBody Map<String, Object> body) {
        return service.requestProposalChange(roomId, authorization, match, body);
    }

    @PostMapping("/{roomId}/proposal/actions/accept")
    public Map<String, Object> acceptProposal(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "If-Match", required = false) String match,
            @RequestBody(required = false) Map<String, Object> body) {
        return service.acceptProposal(roomId, authorization, match, body == null ? Map.of() : body);
    }

    @GetMapping("/{roomId}/sandbox")
    public Map<String, Object> sandbox(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return service.getSandbox(roomId, authorization);
    }

    @PostMapping("/{roomId}/sandbox/actions/launch")
    public Map<String, Object> launchSandbox(@PathVariable String roomId,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> body) {
        return service.launchSandbox(roomId, authorization, body);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static String text(Object value) { return value == null ? "" : value.toString(); }
}
