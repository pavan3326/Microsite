package com.intellect.dealstudio.handover;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.config.WebConfig;
import com.intellect.dealstudio.iam.Caller;

/**
 * REST endpoints for Wave 4A Immutable Solution Baselines & P5 Delivery Handover (F32, F33, S12).
 */
@RestController
@RequestMapping(WebConfig.API + "/handover")
public class HandoverController {

    private final HandoverService handover;

    public HandoverController(HandoverService handover) {
        this.handover = handover;
    }

    @GetMapping("/opportunities/{oppRef}/baselines")
    public List<Map<String, Object>> baselines(Caller c, @PathVariable String oppRef) {
        return handover.baselines(c, oppRef);
    }

    @PostMapping("/opportunities/{oppRef}/baselines/freeze")
    public Map<String, Object> freeze(Caller c, @PathVariable String oppRef, @RequestBody Map<String, Object> body) {
        return handover.freezeBaseline(c, oppRef, body);
    }

    @PostMapping("/opportunities/{oppRef}/baselines/{baselineId}/accept")
    public Map<String, Object> accept(Caller c, @PathVariable String oppRef, @PathVariable long baselineId,
                                      @RequestBody(required = false) Map<String, Object> body) {
        return handover.acceptBaseline(c, oppRef, baselineId, body == null ? Map.of() : body);
    }
}
