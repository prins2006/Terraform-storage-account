from typing import Any
import uuid

from fastapi import HTTPException, status
import httpx

from app.config import Settings
from app.models import User
from app.schemas import AnimeCreate, AnimeOut, AnimeStats, AnimeUpdate


class InternalServiceClient:
    def __init__(self, settings: Settings):
        self._base_url = settings.internal_service_url or ""
        self._api_key = settings.internal_service_api_key or ""
        self._timeout = settings.internal_service_timeout_seconds

    def _headers(self, actor: User | None = None) -> dict[str, str]:
        headers = {"X-Internal-API-Key": self._api_key}
        if actor is not None:
            headers["X-User-Id"] = str(actor.id)
            headers["X-User-Role"] = actor.role
        return headers

    def _request(
        self,
        method: str,
        path: str,
        *,
        actor: User | None = None,
        params: dict[str, Any] | None = None,
        json: dict[str, Any] | None = None,
    ) -> httpx.Response:
        url = f"{self._base_url}{path}"
        try:
            with httpx.Client(timeout=self._timeout) as client:
                response = client.request(
                    method,
                    url,
                    headers=self._headers(actor),
                    params=params,
                    json=json,
                )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Internal service unreachable: {type(exc).__name__}",
            ) from exc

        if response.status_code >= 400:
            detail: Any
            try:
                body = response.json()
                detail = body.get("detail", response.text)
            except ValueError:
                detail = response.text or "Internal service error"
            if response.status_code in {401, 403} and path.startswith("/internal/") and "API-Key" in str(detail):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Internal service rejected service credentials",
                )
            raise HTTPException(status_code=response.status_code, detail=detail)
        return response

    def check_ready(self) -> None:
        self._request("GET", "/internal/health")

    def check_health(self) -> dict[str, Any]:
        response = self._request("GET", "/internal/health")
        return response.json()

    def get_stats(self) -> AnimeStats:
        response = self._request("GET", "/internal/anime/stats")
        return AnimeStats.model_validate(response.json())

    def list_anime(
        self,
        *,
        search: str | None = None,
        status_filter: str | None = None,
        genre: str | None = None,
        owner_id: uuid.UUID | None = None,
        sort: str = "updated_desc",
    ) -> list[AnimeOut]:
        params: dict[str, Any] = {"sort": sort}
        if search:
            params["search"] = search
        if status_filter:
            params["status"] = status_filter
        if genre:
            params["genre"] = genre
        if owner_id:
            params["owner_id"] = str(owner_id)
        response = self._request("GET", "/internal/anime", params=params)
        return [AnimeOut.model_validate(item) for item in response.json()]

    def get_anime(self, anime_id: uuid.UUID) -> AnimeOut:
        response = self._request("GET", f"/internal/anime/{anime_id}")
        return AnimeOut.model_validate(response.json())

    def create_anime(self, payload: AnimeCreate, actor: User) -> AnimeOut:
        response = self._request(
            "POST",
            "/internal/anime",
            actor=actor,
            json=payload.model_dump(mode="json"),
        )
        return AnimeOut.model_validate(response.json())

    def update_anime(self, anime_id: uuid.UUID, payload: AnimeUpdate, actor: User) -> AnimeOut:
        response = self._request(
            "PATCH",
            f"/internal/anime/{anime_id}",
            actor=actor,
            json=payload.model_dump(mode="json", exclude_unset=True),
        )
        return AnimeOut.model_validate(response.json())

    def delete_anime(self, anime_id: uuid.UUID, actor: User) -> None:
        self._request("DELETE", f"/internal/anime/{anime_id}", actor=actor)
