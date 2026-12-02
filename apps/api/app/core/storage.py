"""S3-compatible object storage adapter (MinIO locally, AWS S3/R2 in prod).

Designed around aioboto3's async client. The client is created per-operation
inside a context manager because aioboto3 sessions are not safely shareable
across event loops. Objects are private by default; callers use presigned URLs
for time-limited access.
"""

from __future__ import annotations

import aioboto3
from botocore.config import Config as BotoConfig

from app.core.config import Settings, get_settings


class StorageError(Exception):
    """Raised when an object-storage operation fails."""


class S3Storage:
    """Thin async wrapper around an S3-compatible bucket."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._session = aioboto3.Session()

    @property
    def bucket(self) -> str:
        return self._settings.s3_bucket_name

    def _client_kwargs(self) -> dict:
        s = self._settings
        return {
            "service_name": "s3",
            "endpoint_url": s.s3_endpoint_url,
            "region_name": s.s3_region,
            "aws_access_key_id": s.s3_access_key_id,
            "aws_secret_access_key": s.s3_secret_access_key,
            "config": BotoConfig(
                signature_version="s3v4",
                s3={"addressing_style": "path" if s.s3_use_path_style else "virtual"},
            ),
        }

    async def upload(
        self,
        key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
    ) -> str:
        """Upload bytes to `key` and return the object key."""
        try:
            async with self._session.client(**self._client_kwargs()) as client:
                await client.put_object(
                    Bucket=self.bucket,
                    Key=key,
                    Body=data,
                    ContentType=content_type,
                )
        except Exception as exc:  # noqa: BLE001 - normalize client errors
            raise StorageError(f"upload failed for '{key}': {exc}") from exc
        return key

    async def delete(self, key: str) -> None:
        try:
            async with self._session.client(**self._client_kwargs()) as client:
                await client.delete_object(Bucket=self.bucket, Key=key)
        except Exception as exc:  # noqa: BLE001
            raise StorageError(f"delete failed for '{key}': {exc}") from exc

    async def presigned_get_url(self, key: str, *, expires_in: int = 3600) -> str:
        """Return a time-limited GET URL for a private object."""
        try:
            async with self._session.client(**self._client_kwargs()) as client:
                return await client.generate_presigned_url(
                    "get_object",
                    Params={"Bucket": self.bucket, "Key": key},
                    ExpiresIn=expires_in,
                )
        except Exception as exc:  # noqa: BLE001
            raise StorageError(f"presign failed for '{key}': {exc}") from exc

    async def healthcheck(self) -> bool:
        """Return True if the bucket is reachable, False otherwise."""
        try:
            async with self._session.client(**self._client_kwargs()) as client:
                await client.head_bucket(Bucket=self.bucket)
            return True
        except Exception:  # noqa: BLE001
            return False


def get_storage() -> S3Storage:
    """FastAPI dependency factory for the storage adapter."""
    return S3Storage()
