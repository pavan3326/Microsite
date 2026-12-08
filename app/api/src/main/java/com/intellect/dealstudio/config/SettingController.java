package com.intellect.dealstudio.config;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.intellect.dealstudio.iam.Caller;

/** Business-unit settings. Today only segregation of duties on bid sign-off (decision D1). */
@RestController
@RequestMapping(WebConfig.API + "/settings/business-units/{bu}/segregation-of-duties")
public class SettingController {

    private final SettingService settings;

    public SettingController(SettingService settings) {
        this.settings = settings;
    }

    @GetMapping
    public Map<String, Object> read(Caller c, @PathVariable String bu) {
        return settings.read(c, bu);
    }

    @PutMapping
    public Map<String, Object> change(Caller c, @PathVariable String bu, @RequestBody Map<String, Object> body) {
        return settings.setSegregation(c, bu, body.get("enabled"), body.get("reason"));
    }
}
