"""CLI script to create an admin account.

Usage:
    python -m scripts.create_admin --email admin@example.com --name "Admin" --password "..."
    or run without arguments for interactive prompts.
"""

import argparse
import getpass
import sys

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User
from app.services.auth_service import normalize_email


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create an Asmanjas admin account.")
    parser.add_argument("--email", help="Admin email address")
    parser.add_argument("--name", help="Admin display name")
    parser.add_argument("--password", help="Admin password (min 8 chars)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    email_raw = args.email or input("Admin email: ")
    name_raw = args.name or input("Admin name: ")
    password = args.password or getpass.getpass("Admin password (min 8 chars): ")

    email = normalize_email(email_raw)
    name = name_raw.strip()

    if not email or "@" not in email:
        print("Error: Valid email is required.", file=sys.stderr)
        return 1
    if not name:
        print("Error: Name cannot be empty.", file=sys.stderr)
        return 1
    if len(password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.email == email))
        if existing is not None:
            print(f"Error: User with email '{email}' already exists.", file=sys.stderr)
            return 1

        admin = User(
            name=name,
            email=email,
            password_hash=hash_password(password),
            role="admin",
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        print(f"Created admin user: {admin.email} (id={admin.id})")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
