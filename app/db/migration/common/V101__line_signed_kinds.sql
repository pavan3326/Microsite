-- Deal Studio V101: a line can need two reviewers (a priced build that was also downgraded needs commercial and product).
-- SIGNED_KINDS lists the reviewer kinds (COMMERCIAL, PRODUCT) that have signed since the line last changed.
-- The line is approved only when every kind its open flags need has signed. Any change to the answer, fit, price or
-- promise clears it.
ALTER TABLE DS_BID_REQUIREMENT_LINE ADD SIGNED_KINDS VARCHAR2(60);
