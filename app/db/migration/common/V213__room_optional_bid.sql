-- Wave 1 (UXR-001): Quick rooms created via Deal Studio Intake do not require a formal bid.
-- Allow DS_ROOM_ROOM.BID_ID to be nullable so approved pursuit rooms become real, isolated guest rooms.
ALTER TABLE DS_ROOM_ROOM MODIFY BID_ID NUMBER NULL;
