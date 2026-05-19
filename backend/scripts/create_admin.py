#!/usr/bin/env python3
"""
Create a superadmin user from the command line.

Usage (inside the container or a local venv):
    python scripts/create_admin.py

Or pass values directly via environment variables to skip the prompts:
    ADMIN_USERNAME=admin ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=secret \
        python scripts/create_admin.py
"""
import os
import sys

# Make sure the app package is importable when running from the project root
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def main() -> None:
    from app.core.security import hash_password
    from app.database import SessionLocal
    from app.models.user import User

    username = os.getenv("ADMIN_USERNAME") or input("Username: ").strip()
    email    = os.getenv("ADMIN_EMAIL")    or input("Email: ").strip()
    password = os.getenv("ADMIN_PASSWORD") or input("Password: ").strip()

    if not username or not email or not password:
        print("ERROR: username, email, and password are all required.")
        sys.exit(1)

    db = SessionLocal()
    try:
        existing = db.query(User).filter(
            (User.username == username) | (User.email == email)
        ).first()
        if existing:
            print(f"ERROR: A user with username '{username}' or email '{email}' already exists.")
            sys.exit(1)

        user = User(
            username=username,
            email=email,
            hashed_password=hash_password(password),
            role="superadmin",
            is_active=True,
        )
        db.add(user)
        db.commit()
        print(f"Superadmin '{username}' created successfully (id={user.id}).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
