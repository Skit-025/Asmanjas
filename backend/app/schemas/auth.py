from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.user import UserOut


def validate_strong_password(password: str) -> str:
    if any(ch.isspace() for ch in password):
        raise ValueError("Password must not contain spaces.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters.")
    if not any("A" <= ch <= "Z" for ch in password):
        raise ValueError("Password must include at least 1 uppercase letter.")
    if not any("a" <= ch <= "z" for ch in password):
        raise ValueError("Password must include at least 1 lowercase letter.")
    if not any(ch.isdigit() for ch in password):
        raise ValueError("Password must include at least 1 number.")
    if not any(not ch.isalnum() and not ch.isspace() for ch in password):
        raise ValueError("Password must include at least 1 special character.")
    return password


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class CompleteGoogleSignupRequest(BaseModel):
    onboarding_token: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=120)
    nationality: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
