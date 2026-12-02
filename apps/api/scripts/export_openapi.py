#!/usr/bin/env python
"""Dump the FastAPI OpenAPI schema to JSON.

Used by the TypeScript codegen pipeline (`npm run generate:api-client`) so the
schema can be produced without starting uvicorn or touching a database: FastAPI
builds `/openapi.json` from the route definitions alone.

Usage (from `apps/api`):

    python scripts/export_openapi.py --output openapi.json
    python scripts/export_openapi.py            # writes JSON to stdout
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Make `app` importable when the script is executed from anywhere.
API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.main import app  # noqa: E402  (import after sys.path setup)


def build_schema() -> dict:
    """Return the OpenAPI document for the running application."""
    return app.openapi()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--output",
        "-o",
        default="-",
        help="destination file, or '-' for stdout (default: %(default)s)",
    )
    parser.add_argument("--indent", type=int, default=2, help="JSON indent (default: 2)")
    args = parser.parse_args(argv)

    payload = json.dumps(build_schema(), indent=args.indent, ensure_ascii=False) + "\n"

    if args.output == "-":
        sys.stdout.write(payload)
    else:
        destination = Path(args.output)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(payload, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
