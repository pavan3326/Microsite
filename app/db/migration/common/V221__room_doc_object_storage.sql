-- Deal Studio V221: Move microsite document payloads from base64 CLOBs in DS_PUR_ROOM_DOC to object storage.
-- Keeps only metadata, object storage key, and content digest in the database so large proposals and security packs
-- (25 MB+) stream directly to and from object storage.

ALTER TABLE DS_PUR_ROOM_DOC ADD STORAGE_KEY VARCHAR2(500);
ALTER TABLE DS_PUR_ROOM_DOC ADD SHA256 VARCHAR2(64);
ALTER TABLE DS_PUR_ROOM_DOC DROP COLUMN CONTENT_B64;
