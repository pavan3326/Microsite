"""Contract hygiene checks over projects/wc-api/contracts/*.yaml (docs/fixes/contract-hygiene.md).

Run: python tools/check_contracts.py   (exit 1 when a check fails)
Checks: every file parses; operationIds unique; every operation that accepts If-Match declares 412;
every operation declares 400 BadRequest and 401 Unauthenticated; every 409 is the shared `Conflict`;
every domain contract applies `security: bearerAuth`;
every POST answering 201/202 accepts Idempotency-Key and declares 422 (wave 8b); `x-status` is only `reserved`, with
an `x-status-reason` (wave 8b).
No file is exempt (clients.yaml and session.yaml joined in batch B, 6 Oct 2026).
"""
import glob
import os
import sys
from collections import defaultdict

import yaml

ROOT = os.path.join(os.path.dirname(__file__), '..', 'projects', 'wc-api', 'contracts')
METHODS = ('get', 'put', 'post', 'patch', 'delete')
CONFLICT = './_common.yaml#/components/responses/Conflict'


def resolve(param, local):
    if isinstance(param, dict) and '$ref' in param:
        ref = param['$ref']
        if ref.startswith('#/'):
            return resolve(local.get(ref.split('/')[-1], {}), local)
        if ref.endswith('/IfMatch'):
            return {'name': 'If-Match'}
        return {'name': 'Idempotency-Key'} if ref.endswith('/IdempotencyKey') else {}
    return param or {}


def main():
    problems, ids = [], defaultdict(list)
    for path in sorted(glob.glob(os.path.join(ROOT, '*.yaml'))):
        name = os.path.basename(path)
        try:
            doc = yaml.safe_load(open(path, encoding='utf-8'))
        except yaml.YAMLError as e:
            problems.append(f'{name}: does not parse ({e})')
            continue
        local = (doc.get('components') or {}).get('parameters') or {}
        if name != '_common.yaml' and not doc.get('security'):
            problems.append(f'{name}: no top-level security')
        for p, item in (doc.get('paths') or {}).items():
            shared = item.get('parameters', [])
            for m in METHODS:
                op = item.get(m)
                if not op:
                    continue
                oid = op.get('operationId', f'{m.upper()} {p}')
                ids[oid].append(name)
                resp = {str(k): v for k, v in (op.get('responses') or {}).items()}
                params = [resolve(x, local) for x in shared + op.get('parameters', [])]
                out = problems
                if any(x.get('name') == 'If-Match' for x in params) and '412' not in resp:
                    out.append(f'{name} {oid}: accepts If-Match but declares no 412')
                # Wave 8b: a POST that creates (201 or 202) carries Idempotency-Key and declares 422 (VAL-IDEMPOTENCY).
                if m == 'post' and ('201' in resp or '202' in resp):
                    if not any(x.get('name') == 'Idempotency-Key' for x in params):
                        out.append(f'{name} {oid}: creates (201/202) but accepts no Idempotency-Key')
                    if '422' not in resp:
                        out.append(f'{name} {oid}: accepts Idempotency-Key but declares no 422')
                if x_status := op.get('x-status'):
                    if x_status != 'reserved' or not op.get('x-status-reason'):
                        out.append(f'{name} {oid}: x-status must be reserved with an x-status-reason')
                for code in ('400', '401'):
                    if code not in resp:
                        out.append(f'{name} {oid}: no {code}')
                if '409' in resp and resp['409'].get('$ref') != CONFLICT:
                    out.append(f'{name} {oid}: 409 is not the shared Conflict')
    for oid, files in ids.items():
        if len(files) > 1:
            problems.append(f'duplicate operationId {oid}: {", ".join(files)}')
    print(f'{sum(len(v) for v in ids.values())} operations, {len(ids)} distinct ids')
    for line in problems:
        print('FAIL', line)
    print('OK' if not problems else f'{len(problems)} problems')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
