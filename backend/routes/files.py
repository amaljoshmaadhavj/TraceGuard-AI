"""
File upload and management routes
"""

from fastapi import APIRouter, UploadFile, File, HTTPException, Form
from typing import Optional
import os
import shutil
from datetime import datetime
import uuid
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

# In-memory storage for demo (replace with database later)
uploaded_files = {}


@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    category: Optional[str] = Form(None),
    analysis_type: Optional[str] = Form(None),
    notes: Optional[str] = Form(None)
):
    """
    Upload an EVTX or PCAP file
    Optional parameters:
    - category: The forensic category (execution, credential_access, lateral_movement, network_logs)
    - analysis_type: Type of analysis (General Analysis, Image Analysis, etc.)
    - notes: Additional context about the file
    """
    try:
        # Sanitize filename to prevent path traversal on upload
        safe_filename = os.path.basename((file.filename or "").replace("\\", "/"))
        if not safe_filename or safe_filename in (".", ".."):
            raise HTTPException(status_code=400, detail="Invalid filename")

        # Validate file type
        allowed_extensions = ['.evtx', '.pcap']
        file_ext = os.path.splitext(safe_filename)[1].lower()
        
        # Handle files with no extension that are clearly network logs
        if file_ext == '' and ('ucap' in safe_filename.lower() or 'pcap' in safe_filename.lower()):
            file_ext = '.pcap'
        
        if file_ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail=f"File type '{file_ext}' not supported. Supported: .evtx, .pcap")
        
        # Validate and use the provided category
        valid_categories = ['execution', 'credential_access', 'lateral_movement', 'network_logs']
        
        # Debug: Log the received category
        logger.info(f"Received category from form: '{category}' (type: {type(category).__name__})")
        
        if file_ext == '.evtx':
            # For EVTX files, respect the user's category selection
            if category and category.lower().strip() in valid_categories:
                target_category = category.lower().strip()
                logger.info(f"Category validated: '{target_category}'")
            else:
                # Default to lateral_movement if no valid category provided
                target_category = "lateral_movement"
                logger.warning(f"Category '{category}' is invalid or empty. Defaulting to 'lateral_movement'")
            logger.info(f"EVTX file '{safe_filename}' assigned to category '{target_category}'")
        elif file_ext == '.pcap':
            # PCAP files always go to network_logs
            target_category = "network_logs"
        else:
            # Fallback for other files
            target_category = category.lower().strip() if category and category.lower().strip() in valid_categories else "lateral_movement"
        
        logger.info(f"Target category for '{safe_filename}': {target_category}")
        
        # Create file ID
        file_id = str(uuid.uuid4())
        
        # Use absolute path to data directory and verify resolved path stays inside it
        backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        data_dir = os.path.abspath(os.path.join(os.path.dirname(backend_dir), "data", target_category))
        os.makedirs(data_dir, exist_ok=True)
        
        file_path = os.path.abspath(os.path.join(data_dir, safe_filename))
        if os.path.commonpath([data_dir, file_path]) != data_dir:
            raise HTTPException(status_code=400, detail="Invalid upload path")
        
        content = await file.read()
        with open(file_path, "wb") as f:
            f.write(content)
        
        # Store file info
        file_info = {
            'id': file_id,
            'filename': safe_filename,
            'category': target_category,
            'file_type': file_ext,
            'size': len(content),
            'upload_date': datetime.now().isoformat(),
            'status': 'ready',
            'path': file_path,
            'analysis_type': analysis_type or 'General Analysis',
            'notes': (notes or '')[:1000]
        }
        
        uploaded_files[file_id] = file_info
        
        logger.info(f"File uploaded to {target_category}: {safe_filename}")
        
        return {
            "success": True,
            "message": f"File {safe_filename} uploaded successfully to {target_category}",
            "file_id": file_id,
            "filename": safe_filename,
            "category": target_category,
            "analysis_type": analysis_type or "General Analysis"
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Upload error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/")
async def list_files(include_existing: bool = False):
    """
    Get list of files uploaded in the current session.
    Pass ?include_existing=true to also include pre-existing files from data/.
    """
    try:
        files_list = [
            {
                'id': info['id'],
                'filename': info['filename'],
                'category': info['category'],
                'type': info['file_type'],
                'size': info['size'],
                'upload_date': info['upload_date'],
                'status': info['status'],
            }
            for info in uploaded_files.values()
        ]

        if include_existing:
            backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            base_data_dir = os.path.join(os.path.dirname(backend_dir), "data")
            seen_keys = {(item['category'], item['filename']) for item in files_list}

            if os.path.exists(base_data_dir):
                for category in sorted(os.listdir(base_data_dir)):
                    category_path = os.path.join(base_data_dir, category)
                    if os.path.isdir(category_path):
                        for filename in sorted(os.listdir(category_path)):
                            filepath = os.path.join(category_path, filename)
                            key = (category, filename)
                            if os.path.isfile(filepath) and key not in seen_keys:
                                seen_keys.add(key)
                                files_list.append({
                                    'id': f"{category}/{filename}",
                                    'filename': filename,
                                    'category': category,
                                    'type': os.path.splitext(filename)[1].lower(),
                                    'size': os.path.getsize(filepath),
                                    'upload_date': datetime.fromtimestamp(os.path.getmtime(filepath)).isoformat(),
                                    'status': 'indexed',
                                })

        return {
            "total": len(files_list),
            "files": files_list,
        }

    except Exception as e:
        logger.error(f"List files error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{file_id}")
async def delete_file(file_id: str):
    """
    Delete a file by uploaded UUID or filename in data/
    """
    try:
        deleted = False

        if file_id in uploaded_files:
            file_info = uploaded_files[file_id]
            if os.path.exists(file_info['path']):
                os.remove(file_info['path'])
            del uploaded_files[file_id]
            deleted = True
        else:
            # Fallback: look up by safe basename across data/ categories
            safe_name = os.path.basename(file_id)
            if not safe_name or safe_name != file_id:
                raise HTTPException(status_code=400, detail="Invalid file identifier")

            backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            base_data_dir = os.path.abspath(os.path.join(os.path.dirname(backend_dir), "data"))

            if os.path.exists(base_data_dir):
                for category in os.listdir(base_data_dir):
                    category_path = os.path.join(base_data_dir, category)
                    if os.path.isdir(category_path):
                        candidate = os.path.abspath(os.path.join(category_path, safe_name))
                        if os.path.commonpath([base_data_dir, candidate]) == base_data_dir and os.path.isfile(candidate):
                            os.remove(candidate)
                            deleted = True
                            break

        if not deleted:
            raise HTTPException(status_code=404, detail=f"File not found: {file_id}")

        logger.info(f"File deleted: {file_id}")

        return {"success": True, "message": "File deleted successfully"}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Delete file error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
