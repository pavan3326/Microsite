-- 10-Dec-2026: Deal Studio is used by Intellect staff working prospects' and clients' RFPs. The SEL role is the
-- Sales lead (as in design/01_strategy.md), not a "seller". V3 is applied and frozen, so the name changes here.
UPDATE DS_IAM_ROLE SET ROLE_NAME = 'Sales lead' WHERE ROLE_CODE = 'SEL';
-- The prospect's guest roles are the prospect team, not a "buying team".
UPDATE DS_IAM_ROLE SET ROLE_GROUP = 'Prospect team' WHERE ROLE_GROUP = 'Buying team';
