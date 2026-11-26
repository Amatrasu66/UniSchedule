"""Backward-compatible facade & CLI for ``backend.audit``."""
import sys

from backend.audit import (  # noqa: F401
    _table_cols,
    audit_locked_blocks,
    audit_snapshot,
    audit_specializations,
    check_required_schema,
    load_snapshot,
    main,
    open_readonly,
    report_6c_footprint,
    report_6e_footprint,
    run_audit,
)

if __name__ == "__main__":
    sys.exit(main())
