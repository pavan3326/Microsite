-- Deal Studio V106: signing out. A demo sign-in token is signed, not stored, so signing out keeps the token's
-- SHA-256 hash until the time the token would have expired anyway; a token whose hash is here is refused.
-- Only the hash is kept, never the token. Rows past their expiry are removed at the next sign-out.

CREATE TABLE DS_IAM_SIGNED_OUT (
    TOKEN_SHA256   VARCHAR2(64)  NOT NULL,
    LOGIN          VARCHAR2(120) NOT NULL,
    EXPIRES_AT     TIMESTAMP     NOT NULL,
    SIGNED_OUT_AT  TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT DS_IAM_SIGNED_OUT_PK PRIMARY KEY (TOKEN_SHA256)
);
CREATE INDEX DS_IAM_SIGNED_OUT_EXP_IX ON DS_IAM_SIGNED_OUT (EXPIRES_AT);
