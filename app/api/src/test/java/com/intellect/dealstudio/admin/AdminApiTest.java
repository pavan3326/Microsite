package com.intellect.dealstudio.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The admin area end to end on H2 with the demo data: people and access with four eyes on every grant, the quarterly
 * review, lists with retired values, the product line registry and owner groups. Each test rolls back.
 */
@SpringBootTest(properties = "dealstudio.business-date=2027-01-11")
@AutoConfigureMockMvc
@Transactional
class AdminApiTest {

    static final String API = "/api/ds/v1";
    static final String ADMIN = API + "/admin";

    private final Map<String, String> tokens = new HashMap<>();
    private int keys;

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    // ================================================================== people and access

    @Test
    void administratorSeesEveryoneWithCountsAndTheJoinerWithoutAccess() throws Exception {
        JsonNode p = ok(get(ADMIN + "/people"), "casey.morgan");
        assertThat(texts(p.get("items"), "login")).contains("casey.morgan", "hana.kobayashi", "kenji.sato", "noor.haddad");
        assertThat(find(p.get("items"), "login", "hana.kobayashi").get("roles")).isEmpty();
        assertThat(find(p.get("items"), "login", "kenji.sato").get("pending").asInt()).isEqualTo(1);
        assertThat(p.at("/counts/pending").asInt()).isEqualTo(1);
        assertThat(p.at("/counts/withoutAccess").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(texts(p.get("actions"))).containsExactly("addPerson");
    }

    @Test
    void lineAdminSeesOnlyPeopleOnTheirOwnLineAndNoEmail() throws Exception {
        JsonNode p = ok(get(ADMIN + "/people"), "omar.haddad");
        assertThat(texts(p.get("items"), "login")).contains("asha.rao", "li.wei").doesNotContain("noor.haddad", "hana.kobayashi");
        assertThat(p.has("counts")).isFalse();
        assertThat(p.get("actions")).isEmpty();
        JsonNode asha = ok(get(ADMIN + "/people/asha.rao"), "omar.haddad");
        assertThat(asha.has("email")).isFalse();
        assertThat(asha.at("/access/nameAndJobTitle").asText()).isEqualTo("read");
        assertThat(code(fail(get(ADMIN + "/people/noor.haddad"), "omar.haddad", 404))).isEqualTo("NOT-FOUND");
    }

    @Test
    void someoneWithoutTheScreenIsRefused() throws Exception {
        assertThat(code(fail(get(ADMIN + "/people"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
        assertThat(code(fail(get(ADMIN + "/lists"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
    }

    @Test
    void addPersonIsIdempotentAndAudited() throws Exception {
        String key = key();
        String body = "{\"name\":\"Priya Nair\",\"jobTitle\":\"Solution consultant\",\"email\":\"priya.nair@example.com\",\"region\":\"UK\"}";
        MvcResult first = send(post(ADMIN + "/people").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(body), "casey.morgan");
        assertThat(first.getResponse().getStatus()).isEqualTo(201);
        JsonNode p = json.readTree(first.getResponse().getContentAsString());
        assertThat(p.get("login").asText()).isEqualTo("priya.nair");
        assertThat(p.get("source").asText()).isEqualTo("MANUAL");
        MvcResult again = send(post(ADMIN + "/people").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(body), "casey.morgan");
        assertThat(again.getResponse().getStatus()).isEqualTo(201);
        assertThat(again.getResponse().getHeader("Idempotent-Replayed")).isEqualTo("true");
        assertThat(count("SELECT COUNT(*) FROM DS_IAM_USER WHERE LOGIN = 'priya.nair'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'user.provisioned' AND ENTITY_ID = 'priya.nair'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'user.provisioned'")).isGreaterThanOrEqualTo(1);
        // the same key with another request is refused
        JsonNode reused = fail(post(ADMIN + "/people").header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Someone Else\"}"), "casey.morgan", 422);
        assertThat(code(reused)).isEqualTo("VAL-IDEMPOTENCY");
        assertThat(code(fail(post(ADMIN + "/people").contentType(MediaType.APPLICATION_JSON).content(body), "casey.morgan", 400)))
                .isEqualTo("VAL-REQ");
        // a second person with the same sign-in is refused
        assertThat(code(fail(post(ADMIN + "/people").header("Idempotency-Key", key()).contentType(MediaType.APPLICATION_JSON)
                .content(body), "casey.morgan", 409))).isEqualTo("PERSON-EXISTS");
    }

    @Test
    void securityCannotAddPeople() throws Exception {
        JsonNode r = fail(post(ADMIN + "/people").header("Idempotency-Key", key()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Priya Nair\"}"), "riya.shah", 403);
        assertThat(code(r)).isIn("FIELD-READ-ONLY", "ACCESS-NO-PERMISSION");
    }

    @Test
    void aGrantNeedsSecurityAndTakesEffectOnTheNextRequest() throws Exception {
        // the seller holds no functional lead role yet
        assertThat(texts(ok(get(API + "/session"), "sam.okafor").get("grants"), "role")).doesNotContain("FNL");
        JsonNode req = ok(created(post(ADMIN + "/people/sam.okafor/grant-requests"),
                Map.of("role", "FNL", "scope", Map.of("kind", "productLine", "code", "EMACH_WEALTH"),
                        "reason", "Joins the Wealth bid team as a functional lead.")), "casey.morgan", 201);
        assertThat(req.get("status").asText()).isEqualTo("PENDING");
        assertThat(texts(req.get("actions"))).containsExactly("withdraw");
        // waiting: still no grant
        assertThat(texts(ok(get(API + "/session"), "sam.okafor").get("grants"), "role")).doesNotContain("FNL");
        // the administrator who asked cannot approve (no permission); security can
        assertThat(fail(approve(req), "casey.morgan", 403).at("/errors/0/code").asText()).isIn("FIELD-READ-ONLY", "ACCESS-NO-PERMISSION");
        JsonNode done = ok(approve(req), "riya.shah");
        assertThat(done.get("status").asText()).isEqualTo("APPROVED");
        assertThat(done.at("/decidedBy/login").asText()).isEqualTo("riya.shah");
        JsonNode session = ok(get(API + "/session"), "sam.okafor");
        assertThat(texts(session.get("grants"), "role")).contains("FNL");
        assertThat(count("SELECT COUNT(*) FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID "
                + "WHERE u.LOGIN = 'sam.okafor' AND g.APPROVED_BY = 'riya.shah' AND g.GRANTED_BY = 'casey.morgan'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'role.assigned'")).isGreaterThanOrEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'role.assigned'")).isGreaterThanOrEqualTo(1);
        // approving again is refused
        assertThat(code(fail(approve(req), "riya.shah", 409))).isEqualTo("GRANT-STATE");
    }

    @Test
    void securityCannotApproveARoleForThemselves() throws Exception {
        JsonNode req = ok(created(post(ADMIN + "/people/riya.shah/grant-requests"),
                Map.of("role", "PRV", "scope", Map.of("kind", "productLine", "code", "EMACH_WEALTH"),
                        "reason", "Covers product review in January.")), "casey.morgan", 201);
        JsonNode seen = find(ok(get(ADMIN + "/grant-requests"), "riya.shah").get("items"), "id", req.get("id").asText());
        assertThat(seen.get("heldBack").asText()).isEqualTo("OWN_ROLE");
        assertThat(seen.get("actions")).isEmpty();
        assertThat(code(fail(approve(req), "riya.shah", 403))).isEqualTo("ADMIN-FOUR-EYES");
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'role.approve.refused'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_IAM_ROLE_GRANT g JOIN DS_IAM_USER u ON u.USER_ID = g.USER_ID "
                + "WHERE u.LOGIN = 'riya.shah' AND g.ROLE_CODE = 'PRV'")).isZero();
    }

    @Test
    void rejectNeedsANoteAndWithdrawIsForTheAsker() throws Exception {
        JsonNode pending = ok(get(ADMIN + "/grant-requests"), "riya.shah").get("items").get(0);
        assertThat(pending.at("/person/login").asText()).isEqualTo("kenji.sato");
        assertThat(texts(pending.get("actions"))).containsExactly("approve", "reject");
        assertThat(code(fail(post(ADMIN + "/grant-requests/" + pending.get("id").asText() + "/actions/reject")
                .contentType(MediaType.APPLICATION_JSON).content("{}"), "riya.shah", 422))).isEqualTo("VAL-REQ");
        assertThat(code(fail(post(ADMIN + "/grant-requests/" + pending.get("id").asText() + "/actions/withdraw"), "riya.shah", 403)))
                .isEqualTo("ACCESS-NO-PERMISSION");
        JsonNode w = ok(post(ADMIN + "/grant-requests/" + pending.get("id").asText() + "/actions/withdraw")
                .header("If-Match", "\"" + pending.get("version").asText() + "\""), "casey.morgan");
        assertThat(w.get("status").asText()).isEqualTo("WITHDRAWN");
    }

    @Test
    void duplicateAndWholeScopeDealGrantsAreRefused() throws Exception {
        assertThat(code(fail(created(post(ADMIN + "/people/asha.rao/grant-requests"),
                Map.of("role", "FNL", "scope", Map.of("kind", "productLine", "code", "EMACH_WEALTH"), "reason", "Again.")),
                "casey.morgan", 409))).isEqualTo("GRANT-EXISTS");
        assertThat(code(fail(created(post(ADMIN + "/people/asha.rao/grant-requests"),
                Map.of("role", "BUH", "scope", Map.of("kind", "deal", "code", "BID-2027-001"), "reason", "One deal.")),
                "casey.morgan", 422))).isEqualTo("VAL-RANGE");
    }

    @Test
    void aDealGrantPutsThePersonOnTheTeamAndRevokingTakesThemOff() throws Exception {
        String team = "SELECT COUNT(*) FROM DS_BID_TEAM t JOIN DS_IAM_USER u ON u.USER_ID = t.USER_ID JOIN DS_BID_BID b ON b.BID_ID = t.BID_ID "
                + "WHERE u.LOGIN = 'kenji.sato' AND b.BID_REF = 'BID-2027-001'";
        // Another slice's seed may already put him on the team: then the grant must not add him, and revoking must not
        // take off a seat it did not create. Either way he is on the team while the grant lasts.
        int before = count(team);
        JsonNode req = ok(created(post(ADMIN + "/people/kenji.sato/grant-requests"),
                Map.of("role", "FNL", "scope", Map.of("kind", "deal", "code", "BID-2027-001"), "reason", "Helps on one bid.")),
                "casey.morgan", 201);
        assertThat(req.at("/scope/kind").asText()).isEqualTo("deal");
        ok(approve(req), "riya.shah");
        assertThat(count(team)).isEqualTo(1);
        JsonNode person = ok(get(ADMIN + "/people/kenji.sato"), "casey.morgan");
        JsonNode g = null;
        for (JsonNode x : person.get("grants")) {
            if ("deal".equals(x.at("/scope/kind").asText())) {
                g = x;
            }
        }
        assertThat(g.at("/scope/kind").asText()).isEqualTo("deal");
        assertThat(code(fail(revoke(g, "{}"), "casey.morgan", 422))).isEqualTo("VAL-REQ");
        JsonNode after = ok(revoke(g, "{\"reason\":\"The bid went in.\"}"), "casey.morgan");
        assertThat(find(after.get("grants"), "id", g.get("id").asText()).get("active").asBoolean()).isFalse();
        assertThat(count(team)).isEqualTo(before);
        assertThat(texts(ok(get(API + "/session"), "kenji.sato").get("grants"), "role")).doesNotContain("FNL");
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'role.revoked'")).isGreaterThanOrEqualTo(1);
    }

    @Test
    void nobodyRemovesTheirOwnRole() throws Exception {
        JsonNode me = ok(get(ADMIN + "/people/casey.morgan"), "casey.morgan");
        JsonNode g = me.get("grants").get(0);
        assertThat(g.get("actions")).isEmpty();
        assertThat(code(fail(revoke(g, "{\"reason\":\"Test\"}"), "casey.morgan", 403))).isEqualTo("ADMIN-FOUR-EYES");
    }

    @Test
    void staleVersionsAreRefused() throws Exception {
        JsonNode p = ok(get(ADMIN + "/people/hana.kobayashi"), "casey.morgan");
        ok(put(ADMIN + "/people/hana.kobayashi").header("If-Match", "\"" + p.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"jobTitle\":\"Senior presales consultant\"}"), "casey.morgan");
        assertThat(code(fail(put(ADMIN + "/people/hana.kobayashi").header("If-Match", "\"" + p.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"jobTitle\":\"Again\"}"), "casey.morgan", 412))).isEqualTo("VERSION-STALE");
    }

    // ------------------------------------------------------------------ the quarterly access review

    @Test
    void theQuarterlyReviewIsPreparedByTheAdministratorAndConfirmedBySecurity() throws Exception {
        JsonNode cur = ok(get(ADMIN + "/access-reviews/current"), "casey.morgan");
        assertThat(cur.get("period").asText()).isEqualTo("2027-Q1");
        assertThat(cur.get("dueDate").asText()).isEqualTo("2027-01-31");
        assertThat(cur.at("/last/period").asText()).isEqualTo("2026-Q4");
        assertThat(cur.has("review")).isFalse();
        assertThat(texts(cur.get("actions"))).containsExactly("start");
        JsonNode r = ok(created(post(ADMIN + "/access-reviews"), Map.of()), "casey.morgan", 201);
        assertThat(r.get("status").asText()).isEqualTo("OPEN");
        long id = r.get("id").asLong();
        // casey cannot submit with lines open
        assertThat(code(fail(post(ADMIN + "/access-reviews/" + id + "/actions/submit"), "casey.morgan", 422))).isEqualTo("REVIEW-INCOMPLETE");
        JsonNode own = null;
        for (JsonNode item : r.get("items")) {
            if (item.has("own")) {
                own = item;
                assertThat(item.get("actions")).isEmpty();
                continue;
            }
            boolean remove = item.at("/person/login").asText().equals("noor.haddad");
            r = ok(put(ADMIN + "/access-reviews/" + id + "/items/" + item.get("id").asText())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(remove ? "{\"decision\":\"REMOVE\",\"note\":\"Moved to another team.\"}" : "{\"decision\":\"KEEP\"}"),
                    "casey.morgan");
        }
        assertThat(own).isNotNull();
        assertThat(code(fail(put(ADMIN + "/access-reviews/" + id + "/items/" + own.get("id").asText())
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"KEEP\"}"), "casey.morgan", 403))).isEqualTo("ADMIN-FOUR-EYES");
        r = ok(post(ADMIN + "/access-reviews/" + id + "/actions/submit"), "casey.morgan");
        assertThat(r.get("status").asText()).isEqualTo("SUBMITTED");
        // security decides the administrator's own line, then confirms
        assertThat(code(fail(post(ADMIN + "/access-reviews/" + id + "/actions/confirm"), "riya.shah", 422))).isEqualTo("REVIEW-INCOMPLETE");
        ok(put(ADMIN + "/access-reviews/" + id + "/items/" + own.get("id").asText()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"KEEP\"}"), "riya.shah");
        r = ok(post(ADMIN + "/access-reviews/" + id + "/actions/confirm").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Checked.\"}"), "riya.shah");
        assertThat(r.get("status").asText()).isEqualTo("CONFIRMED");
        assertThat(ok(get(API + "/session"), "noor.haddad").get("grants")).isEmpty();
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION = 'access_review.confirmed'")).isEqualTo(1);
    }

    @Test
    void securityCanReturnAReviewWithANote() throws Exception {
        JsonNode r = ok(created(post(ADMIN + "/access-reviews"), Map.of()), "casey.morgan", 201);
        long id = r.get("id").asLong();
        for (JsonNode item : r.get("items")) {
            if (!item.has("own")) {
                ok(put(ADMIN + "/access-reviews/" + id + "/items/" + item.get("id").asText()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"KEEP\"}"), "casey.morgan");
            }
        }
        ok(post(ADMIN + "/access-reviews/" + id + "/actions/submit"), "casey.morgan");
        r = ok(post(ADMIN + "/access-reviews/" + id + "/actions/return").contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Check the leaver list again.\"}"), "riya.shah");
        assertThat(r.get("status").asText()).isEqualTo("OPEN");
        assertThat(r.get("returnNote").asText()).isEqualTo("Check the leaver list again.");
        assertThat(code(fail(post(ADMIN + "/access-reviews/" + id + "/actions/confirm"), "riya.shah", 409))).isEqualTo("REVIEW-STATE");
    }

    // ================================================================== lists

    @Test
    void listsShowOwnersAndWhoCanEdit() throws Exception {
        JsonNode sop = ok(get(ADMIN + "/lists"), "ben.carter");
        assertThat(find(sop.get("items"), "code", "MEETING_TYPE").get("canEdit").asBoolean()).isTrue();
        assertThat(find(sop.get("items"), "code", "ACTION_STATUS").get("canEdit").asBoolean()).isFalse();
        assertThat(find(ok(get(ADMIN + "/lists"), "casey.morgan").get("items"), "code", "ACTION_STATUS").get("canEdit").asBoolean()).isTrue();
        assertThat(find(ok(get(ADMIN + "/lists"), "omar.haddad").get("items"), "code", "MEETING_TYPE").get("canEdit").asBoolean()).isFalse();
    }

    @Test
    void addRenameRetireAndRestoreAValue() throws Exception {
        JsonNode v = ok(created(post(ADMIN + "/lists/MEETING_TYPE/values"), Map.of("label", "Orals rehearsal")), "ben.carter", 201);
        assertThat(v.get("code").asText()).isEqualTo("ORALS_REHEARSAL");
        assertThat(texts(ok(get(API + "/lists/MEETING_TYPE"), "tom.hale").get("values"), "code")).contains("ORALS_REHEARSAL");
        assertThat(code(fail(created(post(ADMIN + "/lists/MEETING_TYPE/values"), Map.of("label", "orals rehearsal")), "ben.carter", 409)))
                .isEqualTo("LIST-VALUE-EXISTS");
        v = ok(put(ADMIN + "/lists/MEETING_TYPE/values/" + v.get("id").asText()).header("If-Match", "\"" + v.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"label\":\"Orals dry run\",\"order\":0}"), "ben.carter");
        assertThat(v.get("label").asText()).isEqualTo("Orals dry run");
        assertThat(v.get("order").asInt()).isZero();
        v = ok(post(ADMIN + "/lists/MEETING_TYPE/values/" + v.get("id").asText() + "/actions/retire"), "ben.carter");
        assertThat(v.get("active").asBoolean()).isFalse();
        // gone from new records, still readable on old ones
        assertThat(texts(ok(get(API + "/lists/MEETING_TYPE"), "tom.hale").get("values"), "code")).doesNotContain("ORALS_REHEARSAL");
        JsonNode withRetired = ok(get(API + "/lists/MEETING_TYPE?include=retired"), "tom.hale");
        assertThat(find(withRetired.get("values"), "code", "ORALS_REHEARSAL").get("retired").asBoolean()).isTrue();
        v = ok(post(ADMIN + "/lists/MEETING_TYPE/values/" + v.get("id").asText() + "/actions/restore"), "ben.carter");
        assertThat(v.get("active").asBoolean()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM DS_AUD_EVENT WHERE ACTION LIKE 'list.value.%'")).isEqualTo(4);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'config.version.published'")).isGreaterThanOrEqualTo(4);
    }

    @Test
    void fixedListsAndProtectedValuesStay() throws Exception {
        assertThat(code(fail(created(post(ADMIN + "/lists/ACTION_STATUS/values"), Map.of("label", "Parked")), "casey.morgan", 409)))
                .isEqualTo("LIST-LOCKED");
        JsonNode vis = ok(get(ADMIN + "/lists/MEETING_VISIBILITY"), "casey.morgan");
        JsonNode dealTeam = find(vis.get("values"), "code", "DEAL_TEAM");
        assertThat(dealTeam.get("protected").asBoolean()).isTrue();
        assertThat(texts(dealTeam.get("actions"))).doesNotContain("retire");
        assertThat(code(fail(post(ADMIN + "/lists/MEETING_VISIBILITY/values/" + dealTeam.get("id").asText() + "/actions/retire"),
                "casey.morgan", 409))).isEqualTo("LIST-LOCKED");
        // sales operations cannot touch a list it does not own; a line admin reads only
        JsonNode status = ok(get(ADMIN + "/lists/ACTION_STATUS"), "ben.carter");
        assertThat(code(fail(put(ADMIN + "/lists/ACTION_STATUS/values/" + status.get("values").get(0).get("id").asText())
                .contentType(MediaType.APPLICATION_JSON).content("{\"label\":\"x\"}"), "ben.carter", 403))).isEqualTo("FIELD-READ-ONLY");
        assertThat(code(fail(created(post(ADMIN + "/lists/MEETING_TYPE/values"), Map.of("label", "x")), "omar.haddad", 403)))
                .isEqualTo("FIELD-READ-ONLY");
    }

    // ================================================================== product lines and owner groups

    @Test
    void registerALineThenItsAdminCompletesTheDetails() throws Exception {
        JsonNode list = ok(get(ADMIN + "/product-lines"), "casey.morgan");
        assertThat(texts(list.get("items"), "code")).contains("EMACH_WEALTH", "EMACH_LENDING", "EMACH_CUSTODY");
        assertThat(texts(list.get("actions"))).containsExactly("register");
        assertThat(ok(get(ADMIN + "/product-lines"), "omar.haddad").get("actions")).isEmpty();
        JsonNode l = ok(created(post(ADMIN + "/product-lines"), Map.of("name", "eMACH.ai Payments", "businessUnit", "WEALTH",
                "regions", List.of("UK"), "opportunityTypes", List.of("RETAIL"))), "casey.morgan", 201);
        assertThat(l.get("code").asText()).isEqualTo("EMACH_AI_PAYMENTS");
        assertThat(l.get("status").asText()).isEqualTo("REGISTERED");
        assertThat(texts(l.get("missing"))).containsExactly("summary", "currentRelease", "knowledgeSource");
        assertThat(count("SELECT COUNT(*) FROM DS_IAM_OWNER_GROUP WHERE PRODUCT_LINE = 'EMACH_AI_PAYMENTS'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM DS_JOB_OUTBOX WHERE EVENT_NAME = 'productline.registered'")).isEqualTo(1);
        assertThat(code(fail(created(post(ADMIN + "/product-lines"), Map.of("name", "eMACH.ai Payments", "businessUnit", "WEALTH",
                "regions", List.of("UK"), "opportunityTypes", List.of("RETAIL"))), "casey.morgan", 409))).isEqualTo("PRODUCT-LINE-EXISTS");
        // omar administers Wealth only
        JsonNode lending = ok(get(ADMIN + "/product-lines/EMACH_LENDING"), "omar.haddad");
        assertThat(lending.at("/access/summary").asText()).isEqualTo("read");
        assertThat(code(fail(put(ADMIN + "/product-lines/EMACH_LENDING").contentType(MediaType.APPLICATION_JSON)
                .content("{\"summary\":\"x\"}"), "omar.haddad", 403))).isEqualTo("FIELD-READ-ONLY");
        JsonNode w = ok(get(ADMIN + "/product-lines/EMACH_WEALTH"), "omar.haddad");
        assertThat(w.at("/access/summary").asText()).isEqualTo("edit");
        assertThat(w.at("/access/name").asText()).isEqualTo("read");
        w = ok(put(ADMIN + "/product-lines/EMACH_WEALTH").header("If-Match", "\"" + w.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content("{\"currentRelease\":\"R27.1\"}"), "omar.haddad");
        assertThat(w.get("currentRelease").asText()).isEqualTo("R27.1");
        assertThat(code(fail(put(ADMIN + "/product-lines/EMACH_WEALTH").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Renamed\"}"), "omar.haddad", 403))).isEqualTo("FIELD-READ-ONLY");
    }

    @Test
    void theLineAdminAsksForOwnerGroupMembersAndSecurityApproves() throws Exception {
        JsonNode g = ok(get(ADMIN + "/product-lines/EMACH_WEALTH/owner-group"), "omar.haddad");
        assertThat(texts(g.get("slots"), "role")).containsExactly("PLA", "CED", "PLP", "CMO", "SBO", "RGO");
        assertThat(texts(g.get("actions"))).containsExactly("rename", "addMember");
        int cmos = find(g.get("slots"), "role", "CMO").get("members").size();
        assertThat(code(fail(get(ADMIN + "/product-lines/EMACH_LENDING/owner-group"), "omar.haddad", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
        JsonNode req = ok(created(post(ADMIN + "/people/hana.kobayashi/grant-requests"),
                Map.of("role", "CMO", "scope", Map.of("kind", "productLine", "code", "EMACH_WEALTH"), "reason", "Owns Wealth marketing.")),
                "omar.haddad", 201);
        assertThat(code(fail(created(post(ADMIN + "/people/hana.kobayashi/grant-requests"),
                Map.of("role", "CMO", "scope", Map.of("kind", "productLine", "code", "EMACH_LENDING"), "reason", "Not mine.")),
                "omar.haddad", 403))).isEqualTo("ACCESS-OUT-OF-SCOPE");
        assertThat(find(ok(get(ADMIN + "/product-lines/EMACH_WEALTH/owner-group"), "omar.haddad").get("slots"), "role", "CMO")
                .get("waiting")).hasSize(1);
        ok(approve(req), "riya.shah");
        JsonNode cmo = find(ok(get(ADMIN + "/product-lines/EMACH_WEALTH/owner-group"), "omar.haddad").get("slots"), "role", "CMO");
        assertThat(texts(cmo.get("members"), "person")).hasSize(cmos + 1);
        g = ok(put(ADMIN + "/product-lines/EMACH_WEALTH/owner-group").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Wealth product council\"}"), "omar.haddad");
        assertThat(g.get("name").asText()).isEqualTo("Wealth product council");
    }

    @Test
    void aLineWithNoGroupRowCanBeRenamedFromVersionZero() throws Exception {
        JsonNode g = ok(get(ADMIN + "/product-lines/EMACH_LENDING/owner-group"), "casey.morgan");
        long v = g.get("version").asLong();
        JsonNode after = ok(put(ADMIN + "/product-lines/EMACH_LENDING/owner-group").contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", "\"" + v + "\"").content("{\"name\":\"Lending owners\"}"), "casey.morgan");
        assertThat(after.get("name").asText()).isEqualTo("Lending owners");
        assertThat(code(fail(put(ADMIN + "/product-lines/EMACH_LENDING/owner-group").contentType(MediaType.APPLICATION_JSON)
                .header("If-Match", "\"" + v + "\"").content("{\"name\":\"Again\"}"), "casey.morgan", 412))).isEqualTo("VERSION-STALE");
    }

    @Test
    void salesOperationsReadsTheScopesForListValues() throws Exception {
        JsonNode o = ok(get(ADMIN + "/access-options"), "ben.carter");
        assertThat(o.at("/scopes/productLines").size()).isGreaterThan(0);
        assertThat(code(fail(get(ADMIN + "/access-options"), "asha.rao", 403))).isEqualTo("ACCESS-SCREEN");
    }

    // ================================================================== helpers

    private String key() {
        return "admin-test-" + (++keys) + "-" + System.nanoTime();
    }

    private MockHttpServletRequestBuilder created(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return b.header("Idempotency-Key", key()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private MockHttpServletRequestBuilder approve(JsonNode req) {
        return post(ADMIN + "/grant-requests/" + req.get("id").asText() + "/actions/approve");
    }

    private MockHttpServletRequestBuilder revoke(JsonNode grant, String body) {
        return post(ADMIN + "/grants/" + grant.get("id").asText() + "/actions/revoke")
                .header("If-Match", "\"" + grant.get("version").asText() + "\"")
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static JsonNode find(JsonNode arr, String key, String value) {
        for (JsonNode n : arr) {
            if (n.path(key).asText().equals(value)) {
                return n;
            }
        }
        throw new AssertionError("no " + key + "=" + value + " in " + arr);
    }

    private static List<String> texts(JsonNode arr, String key) {
        List<String> out = new ArrayList<>();
        arr.forEach(n -> out.add(n.path(key).asText()));
        return out;
    }

    private static List<String> texts(JsonNode arr) {
        List<String> out = new ArrayList<>();
        arr.forEach(n -> out.add(n.asText()));
        return out;
    }

    private String token(String login) throws Exception {
        if (!tokens.containsKey(login)) {
            MvcResult r = mvc.perform(post(API + "/session/actions/demo-sign-in")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"login\":\"" + login + "\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).as("demo sign-in for " + login).isEqualTo(200);
            tokens.put(login, json.readTree(r.getResponse().getContentAsString()).get("token").asText());
        }
        return tokens.get(login);
    }

    private MvcResult send(MockHttpServletRequestBuilder req, String login) throws Exception {
        return mvc.perform(req.header("Authorization", "Bearer " + token(login))).andReturn();
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login) throws Exception {
        return fail(req, login, 200);
    }

    private JsonNode ok(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        return fail(req, login, status);
    }

    private JsonNode fail(MockHttpServletRequestBuilder req, String login, int status) throws Exception {
        MvcResult r = send(req, login);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(status);
        return json.readTree(r.getResponse().getContentAsString());
    }

    private static String code(JsonNode problem) {
        return problem.at("/errors/0/code").asText();
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
