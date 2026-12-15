from pydantic import BaseModel

class PriceCompareRequest(BaseModel):
    item_name: str
    prices: list[float]
