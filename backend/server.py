from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Dict, Optional, Any
import uuid
from datetime import datetime, timezone
import pandas as pd
import openpyxl
import io
import re
from collections import defaultdict

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI()
api_router = APIRouter(prefix="/api")

# Define Models
class TradeData(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    upload_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    filename: str
    total_rows: int
    year_range: str

class AnalysisResult(BaseModel):
    success: bool
    data: Optional[Dict[str, Any]] = None
    error: Optional[str] = None

# HSN Code Mapping (based on common household steel items)
HSN_MAPPING = {
    "73239990": "Table, kitchen or other household articles of iron or steel",
    "73231000": "Table, kitchen or other household articles of iron or steel; wool or other scouring pads",
    "73239390": "Table, kitchen or other household articles of stainless steel",
    "73211100": "Cooking appliances and plate warmers for gas fuel or both gas and other fuels",
    "73211200": "Cooking appliances and plate warmers for liquid fuel",
    "73218100": "Other cooking appliances and plate warmers",
    "73218900": "Other domestic articles and parts thereof",
}

def parse_goods_description(description):
    """Parse goods description to extract model, quantity, price, and capacity"""
    result = {
        'model_name': '',
        'model_number': '',
        'quantity': None,
        'unit_price_usd': None,
        'capacity': '',
        'unit': ''
    }
    
    if not description or pd.isna(description):
        return result
    
    desc = str(description).upper()
    
    # Extract model name/number (usually at the beginning)
    model_match = re.search(r'^([A-Z0-9-]+)', desc)
    if model_match:
        result['model_number'] = model_match.group(1)
    
    # Extract quantity patterns
    qty_patterns = [
        r'QTY[:\s]*([0-9,]+)\s*(PCS|SET|KGS|SETS)',
        r'\(QTY[:\s]*([0-9,]+)\s*(PCS|SET|KGS|SETS)',
    ]
    
    for pattern in qty_patterns:
        qty_match = re.search(pattern, desc)
        if qty_match:
            result['quantity'] = int(qty_match.group(1).replace(',', ''))
            result['unit'] = qty_match.group(2)
            break
    
    # Extract USD price
    price_patterns = [
        r'USD[:\s]*([0-9.]+)\s*PER',
        r'USD[:\s]*([0-9.]+)',
        r'/USD[:\s]*([0-9.]+)',
    ]
    
    for pattern in price_patterns:
        price_match = re.search(pattern, desc)
        if price_match:
            result['unit_price_usd'] = float(price_match.group(1))
            break
    
    # Extract capacity if present
    capacity_match = re.search(r'([0-9]+\s*(?:ML|L|KG|G|PCS))', desc)
    if capacity_match:
        result['capacity'] = capacity_match.group(1)
    
    return result

def categorize_product(hsn_code, goods_description):
    """Categorize product based on HSN and description"""
    main_category = "Steel"
    sub_category = "Other"
    
    if not goods_description:
        return main_category, sub_category
    
    desc_lower = str(goods_description).lower()
    
    # Sub-category mapping
    if 'scrubber' in desc_lower:
        sub_category = "Scrubber"
    elif 'basket' in desc_lower:
        sub_category = "Basket"
    elif 'hanger' in desc_lower or 'hook' in desc_lower:
        sub_category = "Hanger/Hook"
    elif 'cutlery' in desc_lower or 'spoon' in desc_lower or 'fork' in desc_lower:
        sub_category = "Cutlery"
    elif 'strainer' in desc_lower:
        sub_category = "Strainer"
    elif 'drainer' in desc_lower:
        sub_category = "Drainer"
    elif 'bottle' in desc_lower or 'container' in desc_lower:
        sub_category = "Container/Bottle"
    elif 'stand' in desc_lower:
        sub_category = "Stand"
    elif 'sprinkler' in desc_lower:
        sub_category = "Sprinkler"
    elif 'blender' in desc_lower:
        sub_category = "Blender"
    
    return main_category, sub_category

@api_router.post("/upload")
async def upload_file(file: UploadFile = File(...)):
    """Upload and process Excel file"""
    try:
        # Read the file
        contents = await file.read()
        
        # Load into pandas
        df = pd.read_excel(io.BytesIO(contents))
        
        # Store raw data
        data_dict = df.to_dict('records')
        
        # Extract year range
        if 'DATE' in df.columns:
            df['DATE'] = pd.to_datetime(df['DATE'], errors='coerce')
            years = df['DATE'].dt.year.dropna().unique()
            year_range = f"{int(min(years))} - {int(max(years))}"
        else:
            year_range = "Unknown"
        
        # Store in MongoDB
        upload_doc = {
            "id": str(uuid.uuid4()),
            "upload_date": datetime.now(timezone.utc).isoformat(),
            "filename": file.filename,
            "total_rows": len(df),
            "year_range": year_range,
            "data": data_dict
        }
        
        await db.trade_data.delete_many({})  # Clear previous data
        await db.trade_data.insert_one(upload_doc)
        
        return {
            "success": True,
            "message": "File uploaded successfully",
            "id": upload_doc["id"],
            "total_rows": len(df),
            "year_range": year_range
        }
    
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@api_router.get("/analysis/year-wise")
async def get_year_wise_analysis():
    """Get year-wise summary with YoY growth"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found. Please upload a file first."}
        
        df = pd.DataFrame(doc['data'])
        
        # Parse dates and add year column
        df['DATE'] = pd.to_datetime(df['DATE'], errors='coerce')
        df['Year'] = df['DATE'].dt.year
        
        # Calculate totals by year
        yearly_summary = df.groupby('Year').agg({
            'TOTAL VALUE_INR': 'sum',
            'DUTY PAID_INR': 'sum'
        }).reset_index()
        
        yearly_summary['Grand_Total_INR'] = yearly_summary['TOTAL VALUE_INR'] + yearly_summary['DUTY PAID_INR']
        
        # Calculate YoY growth
        yearly_summary['YoY_Growth_%'] = yearly_summary['Grand_Total_INR'].pct_change() * 100
        
        # Convert to dict
        result = yearly_summary.round(2).to_dict('records')
        
        return {"success": True, "data": result}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/hsn-wise")
async def get_hsn_wise_analysis():
    """Get HSN code-wise summary with % contribution"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        
        # Calculate totals by HSN
        hsn_summary = df.groupby('HS CODE').agg({
            'TOTAL VALUE_INR': 'sum',
            'DUTY PAID_INR': 'sum'
        }).reset_index()
        
        hsn_summary['Grand_Total_INR'] = hsn_summary['TOTAL VALUE_INR'] + hsn_summary['DUTY PAID_INR']
        
        # Calculate % contribution
        total_grand_total = hsn_summary['Grand_Total_INR'].sum()
        hsn_summary['Contribution_%'] = (hsn_summary['Grand_Total_INR'] / total_grand_total) * 100
        
        # Add HSN description
        hsn_summary['HSN_Description'] = hsn_summary['HS CODE'].apply(
            lambda x: HSN_MAPPING.get(str(x), "Other household articles")
        )
        
        # Sort by contribution
        hsn_summary = hsn_summary.sort_values('Contribution_%', ascending=False)
        
        # Top 25 and Others
        top_25 = hsn_summary.head(25).to_dict('records')
        
        if len(hsn_summary) > 25:
            others_sum = hsn_summary.iloc[25:][['TOTAL VALUE_INR', 'DUTY PAID_INR', 'Grand_Total_INR', 'Contribution_%']].sum()
            others = {
                'HS CODE': 'Others',
                'HSN_Description': 'Other categories',
                'TOTAL VALUE_INR': others_sum['TOTAL VALUE_INR'],
                'DUTY PAID_INR': others_sum['DUTY PAID_INR'],
                'Grand_Total_INR': others_sum['Grand_Total_INR'],
                'Contribution_%': others_sum['Contribution_%']
            }
            result = top_25 + [others]
        else:
            result = top_25
        
        # Round values
        for item in result:
            for key in ['TOTAL VALUE_INR', 'DUTY PAID_INR', 'Grand_Total_INR', 'Contribution_%']:
                if key in item:
                    item[key] = round(float(item[key]), 2)
        
        return {"success": True, "data": result}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/category-wise")
async def get_category_wise_analysis():
    """Get category and sub-category breakdown"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        
        # Add categories
        categories = df.apply(
            lambda row: categorize_product(row.get('HS CODE'), row.get('GOODS DESCRIPTION')),
            axis=1
        )
        
        df['Main_Category'] = [cat[0] for cat in categories]
        df['Sub_Category'] = [cat[1] for cat in categories]
        
        # Group by sub-category
        category_summary = df.groupby(['Main_Category', 'Sub_Category']).agg({
            'TOTAL VALUE_INR': 'sum',
            'DUTY PAID_INR': 'sum',
            'QUANTITY': 'sum'
        }).reset_index()
        
        category_summary['Grand_Total_INR'] = category_summary['TOTAL VALUE_INR'] + category_summary['DUTY PAID_INR']
        
        # Calculate % contribution
        total = category_summary['Grand_Total_INR'].sum()
        category_summary['Contribution_%'] = (category_summary['Grand_Total_INR'] / total) * 100
        
        result = category_summary.sort_values('Grand_Total_INR', ascending=False).round(2).to_dict('records')
        
        return {"success": True, "data": result}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/model-wise")
async def get_model_wise_analysis():
    """Get model-wise detailed analysis"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        df['DATE'] = pd.to_datetime(df['DATE'], errors='coerce')
        df['Year'] = df['DATE'].dt.year
        
        # Parse goods description
        parsed_data = df['GOODS DESCRIPTION'].apply(parse_goods_description)
        df['Model_Number'] = [p['model_number'] for p in parsed_data]
        df['Parsed_Qty'] = [p['quantity'] for p in parsed_data]
        df['Parsed_Unit_Price'] = [p['unit_price_usd'] for p in parsed_data]
        
        # Filter valid models
        df_valid = df[df['Model_Number'] != ''].copy()
        
        # Group by year and model
        model_summary = df_valid.groupby(['Year', 'Model_Number']).agg({
            'QUANTITY': 'sum',
            'TOTAL VALUE_INR': 'sum',
            'UNIT PRICE_USD': 'mean',
            'DUTY PAID_INR': 'sum'
        }).reset_index()
        
        model_summary['Avg_Unit_Price_USD'] = model_summary['UNIT PRICE_USD'].round(2)
        model_summary['Per_Unit_Cost_With_Duty'] = (
            (model_summary['TOTAL VALUE_INR'] + model_summary['DUTY PAID_INR']) / model_summary['QUANTITY']
        ).round(2)
        
        result = model_summary.sort_values(['Year', 'TOTAL VALUE_INR'], ascending=[False, False]).head(100).to_dict('records')
        
        return {"success": True, "data": result}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/duty-structure")
async def get_duty_structure_analysis():
    """Analyze duty structures and identify exceptions"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        
        # Calculate duty percentage
        df['Duty_%'] = (df['DUTY PAID_INR'] / df['TOTAL VALUE_INR']) * 100
        
        # Calculate average duty
        avg_duty = df['Duty_%'].mean()
        
        # Identify exceptions (duty > average)
        df['Is_Exception'] = df['Duty_%'] > avg_duty
        
        # Summary statistics
        duty_summary = {
            'average_duty_%': round(avg_duty, 2),
            'min_duty_%': round(df['Duty_%'].min(), 2),
            'max_duty_%': round(df['Duty_%'].max(), 2),
            'median_duty_%': round(df['Duty_%'].median(), 2),
            'total_exceptions': int(df['Is_Exception'].sum()),
            'exception_rate_%': round((df['Is_Exception'].sum() / len(df)) * 100, 2)
        }
        
        # Duty range distribution
        df['Duty_Range'] = pd.cut(
            df['Duty_%'], 
            bins=[0, 5, 10, 15, 20, 100],
            labels=['0-5%', '5-10%', '10-15%', '15-20%', '>20%']
        )
        
        duty_distribution = df['Duty_Range'].value_counts().to_dict()
        duty_distribution = {str(k): int(v) for k, v in duty_distribution.items()}
        
        return {
            "success": True, 
            "data": {
                "summary": duty_summary,
                "distribution": duty_distribution
            }
        }
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/supplier-trends")
async def get_supplier_trends():
    """Get supplier trends analysis"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        df['DATE'] = pd.to_datetime(df['DATE'], errors='coerce')
        df['Year'] = df['DATE'].dt.year
        
        # Use IEC as supplier identifier
        supplier_summary = df.groupby(['Year', 'IEC']).agg({
            'TOTAL VALUE_INR': 'sum',
            'QUANTITY': 'sum'
        }).reset_index()
        
        # Calculate % contribution
        yearly_totals = df.groupby('Year')['TOTAL VALUE_INR'].sum().to_dict()
        supplier_summary['Contribution_%'] = supplier_summary.apply(
            lambda row: (row['TOTAL VALUE_INR'] / yearly_totals[row['Year']]) * 100,
            axis=1
        )
        
        # Get latest year data
        latest_year = supplier_summary['Year'].max()
        latest_suppliers = supplier_summary[supplier_summary['Year'] == latest_year].sort_values(
            'TOTAL VALUE_INR', ascending=False
        )
        
        result = {
            "all_years": supplier_summary.round(2).to_dict('records'),
            "latest_year": int(latest_year),
            "latest_year_suppliers": latest_suppliers.head(10).round(2).to_dict('records')
        }
        
        return {"success": True, "data": result}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

@api_router.get("/analysis/summary")
async def get_overall_summary():
    """Get overall summary statistics"""
    try:
        doc = await db.trade_data.find_one()
        if not doc:
            return {"success": False, "error": "No data found"}
        
        df = pd.DataFrame(doc['data'])
        df['DATE'] = pd.to_datetime(df['DATE'], errors='coerce')
        
        summary = {
            "total_transactions": len(df),
            "total_value_inr": round(df['TOTAL VALUE_INR'].sum(), 2),
            "total_duty_inr": round(df['DUTY PAID_INR'].sum(), 2),
            "grand_total_inr": round(df['TOTAL VALUE_INR'].sum() + df['DUTY PAID_INR'].sum(), 2),
            "total_quantity": round(df['QUANTITY'].sum(), 2),
            "unique_hsn_codes": int(df['HS CODE'].nunique()),
            "unique_suppliers": int(df['IEC'].nunique()),
            "date_range": {
                "start": df['DATE'].min().strftime('%Y-%m-%d'),
                "end": df['DATE'].max().strftime('%Y-%m-%d')
            },
            "avg_transaction_value": round(df['TOTAL VALUE_INR'].mean(), 2)
        }
        
        return {"success": True, "data": summary}
    
    except Exception as e:
        return {"success": False, "error": str(e)}

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()