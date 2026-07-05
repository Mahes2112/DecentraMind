import os
from datetime import datetime
from typing import Optional, List
from sqlmodel import SQLModel, Field, create_engine, Session

# Local SQLite Database file
DATABASE_FILE = "workspace.db"
DATABASE_URL = f"sqlite:///{DATABASE_FILE}"

connect_args = {"check_same_thread": False}
engine = create_engine(DATABASE_URL, connect_args=connect_args)

# --- Database Models ---

class ChatSession(SQLModel, table=True):
    id: str = Field(default=None, primary_key=True)
    title: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ChatMessage(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(foreign_key="chatsession.id", index=True)
    sender: str  # "user" or "assistant"
    content: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class Document(SQLModel, table=True):
    id: str = Field(default=None, primary_key=True)
    session_id: str = Field(foreign_key="chatsession.id", index=True, unique=True)
    original_filename: str
    storage_path: str
    file_size: int
    upload_timestamp: datetime = Field(default_factory=datetime.utcnow)
    processing_status: str  # "uploaded", "verifying", "preparing", "ready", "failed"


class Category(SQLModel, table=True):
    id: str = Field(default=None, primary_key=True)
    document_id: str = Field(foreign_key="document.id", index=True)
    name: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ActionHistory(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(foreign_key="chatsession.id", index=True)
    action_type: str  # "move_pages", "rename_category", "create_category", "delete_category", "merge_categories", "split_category"
    action_data: str  # JSON-serialized payload
    history_order: int
    is_undone: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)

class Page(SQLModel, table=True):
    id: str = Field(default=None, primary_key=True)
    document_id: str = Field(foreign_key="document.id", index=True)
    page_number: int
    pdf_path: str
    image_path: str
    thumbnail_path: str
    ocr_text: Optional[str] = Field(default=None, nullable=True)
    category: Optional[str] = Field(default=None, nullable=True)
    category_id: Optional[str] = Field(default=None, foreign_key="category.id", nullable=True)
    confidence: Optional[float] = Field(default=None, nullable=True)
    reason: Optional[str] = Field(default=None, nullable=True)
    classification_status: str = Field(default="pending")
    created_at: datetime = Field(default_factory=datetime.utcnow)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session
