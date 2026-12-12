package com.intellect.dealstudio.ai.usecase;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * Read-only endpoints of the AI use-case framework (AI use-case framework, 11-Dec-2026).
 *
 *  GET /ai/usecases                 ADM: list definitions with the provider route in effect
 *  GET /ai/usecases/{code}          ADM: one definition incl. instructions and output schema
 *  GET /ai/usecase-runs?jobId=      runs of an AI job with context-pack summary and review tasks
 *  GET /ai/rfp-candidates?bidRef=|oppRef=[&importId=][&includeSuperseded=]  A07 output for the import preview
 * Jobs are still submitted through POST /ai/jobs (AiJobController); there is no write endpoint here.
 */
@RestController
@RequestMapping(WebConfig.API + "/ai")
public class UseCaseController {

    private final UseCaseQueryService service;

    public UseCaseController(UseCaseQueryService service) {
        this.service = service;
    }

    @GetMapping("/usecases")
    public Map<String, Object> list(Caller c) {
        return service.listDefinitions(c);
    }

    @GetMapping("/usecases/{code}")
    public Map<String, Object> detail(Caller c, @PathVariable String code) {
        return service.definition(c, code);
    }

    @GetMapping("/usecase-runs")
    public Map<String, Object> runs(Caller c, @RequestParam("jobId") long jobId) {
        return service.runsForJob(c, jobId);
    }

    @GetMapping("/rfp-candidates")
    public Map<String, Object> rfpCandidates(
            Caller c,
            @RequestParam(value = "bidRef", required = false) String bidRef,
            @RequestParam(value = "oppRef", required = false) String oppRef,
            @RequestParam(value = "importId", required = false) Long importId,
            @RequestParam(value = "includeSuperseded", defaultValue = "false") boolean includeSuperseded) {
        return service.rfpCandidates(c, bidRef, oppRef, importId, includeSuperseded);
    }
}
