import os
import google.generativeai as genai
from dotenv import load_dotenv

# Load env variables
ENV_PATH = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(ENV_PATH)

DEFAULT_MODEL = "gemini-2.5-flash-lite"
COMPLEX_MODEL = "gemini-2.5-flash"

def get_gemini_model(model_name: str = DEFAULT_MODEL, response_json: bool = False):
    """
    Returns an configured Gemini model wrapper using environment variables.
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        genai.configure(api_key=api_key)
    
    generation_config = {}
    if response_json:
        generation_config["response_mime_type"] = "application/json"
        
    return genai.GenerativeModel(model_name, generation_config=generation_config)
