from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    secret_key: str = "dev-insecure-secret-key-change-me-in-production-0123456789"
    database_url: str = "sqlite:///./network_map.db"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days
    nominatim_url: str = "https://nominatim.openstreetmap.org/search"
    upload_dir: str = "uploads"
    max_avatar_bytes: int = 5 * 1024 * 1024  # 5 MiB
    cors_origins: list[str] = ["http://localhost:3000"]


settings = Settings()
