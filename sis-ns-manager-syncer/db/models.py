from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy import DateTime, Integer, String, Boolean, ForeignKey
from datetime import datetime

class Base(DeclarativeBase):
    pass

class SelfServiceCourse(Base):
    __tablename__ = "self_service_courses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    course_unit_realisation_code: Mapped[str] = mapped_column(String, nullable=False)
    source_course_name: Mapped[str] = mapped_column(String, nullable=False)
    start_date: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    end_date: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    self_service_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    allowing_teacher_username: Mapped[str | None] = mapped_column(String, nullable=True)
    demo_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ns_prefix: Mapped[str] = mapped_column(String, nullable=False)
    cluster: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    responsibilities: Mapped[list["SelfServiceCourseResponsibility"]] = relationship(
        back_populates="self_service_course"
    )

    tracked_namespaces: Mapped[list["TrackedNamespace"]] = relationship(
        back_populates="self_service_course"
    )

class SelfServiceCourseResponsibility(Base):
    __tablename__ = "self_service_course_responsibilities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    self_service_course_id: Mapped[int] = mapped_column(Integer, ForeignKey("self_service_courses.id"), nullable=False)
    responsible_person_id: Mapped[str] = mapped_column(String, nullable=False)
    demo_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cluster: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    self_service_course: Mapped["SelfServiceCourse"] = relationship(
        back_populates="responsibilities"
    )

class TrackedNamespace(Base):
    __tablename__ = "tracked_namespaces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    self_service_course_id: Mapped[int] = mapped_column(Integer, ForeignKey("self_service_courses.id"), nullable=False)
    provisioner_user_id: Mapped[str] = mapped_column(String, nullable=False)
    provisioner_username: Mapped[str] = mapped_column(String, nullable=False)
    namespace_name: Mapped[str] = mapped_column(String, nullable=False)
    database_requested: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    database_name: Mapped[str | None] = mapped_column(String, nullable=True)
    demo_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cluster: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    self_service_course: Mapped["SelfServiceCourse"] = relationship(
        back_populates="tracked_namespaces"
    )
