"""Unit tests for the RLS contract that do not need a database."""

from __future__ import annotations

import inspect

from app.core import database as db


def test_policy_expression_matches_runtime_contract() -> None:
    expr = db.RLS_POLICY_EXPRESSION
    assert "current_setting('app.bypass_rls', true) = 'on'" in expr
    assert "current_setting('app.current_company_id', true)" in expr


def test_setting_names() -> None:
    assert db.SETTING_COMPANY_ID == "app.current_company_id"
    assert db.SETTING_BYPASS_RLS == "app.bypass_rls"


def test_dependencies_are_async_generators() -> None:
    assert inspect.isasyncgenfunction(db.get_tenant_db)
    assert inspect.isasyncgenfunction(db.get_bypass_rls_db)
    assert inspect.isasyncgenfunction(db.get_db_session)


def test_tenant_session_and_bypass_session_are_context_managers() -> None:
    assert hasattr(db.tenant_session(1), "__aenter__")
    assert hasattr(db.bypass_rls_session(), "__aenter__")


def test_rls_migration_helpers_are_exposed() -> None:
    from app.db.rls import disable_tenant_rls, enable_tenant_rls

    assert callable(enable_tenant_rls)
    assert callable(disable_tenant_rls)


def test_tenant_model_marks_rls() -> None:
    from app.db.base import Base, TenantModel

    assert Base is not None
    assert TenantModel.__rls__ is True
