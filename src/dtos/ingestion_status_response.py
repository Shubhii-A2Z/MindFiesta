from pydantic import Field
from pydantic import BaseModel

class IngestionStatusResponse(BaseModel):
    """DTO for Ingestion status response"""

    workflow_id: str=Field(..., description="The id of workflow that has started")
    status: str=Field(..., description="The current status of the ingestion workflow")
    files_total: int=Field(..., description="The total number of files being ingested")
    files_completed: int=Field(..., description="The number of files already ingested")
    current_filename: str | None=Field(None, description="The file currently being ingested")
    file_results: list[dict]=Field(default_factory=list, description="Results for completed files")
    progress_error: str | None=Field(None, description="Why workflow progress is unavailable")