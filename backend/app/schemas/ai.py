from pydantic import BaseModel, Field


class AiTextRequest(BaseModel):
    text: str
    language: str | None = Field(default=None, max_length=64)


class AiTextResponse(BaseModel):
    original: str
    suggestion: str
