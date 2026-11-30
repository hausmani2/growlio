"""Seed and restore the Chicken Wings example on location 68 for the browser test."""

import os
import pickle
import sys
from decimal import Decimal

sys.path.insert(0, "/Users/bb/Desktop/tecesthete/growlio/growlio-python-api")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "growlio.settings")

import django

django.setup()

from django.utils import timezone

from food_costing.models import (
    DeliveryAssumptionRevision,
    DeliveryItemPrice,
    DeliveryPlatformSetting,
    DeliveryRecommendationAction,
    DeliveryStatement,
    Ingredient,
    MenuItem,
    Recipe,
    RecipeLine,
)
from restaurant.models import Restaurant

SNAP = os.path.join(os.path.dirname(__file__), ".delivery-p0-snapshot.pkl")
RESTAURANT_ID = 44
LOCATION_ID = 68


def _dump(obj):
    return {field.attname: getattr(obj, field.attname) for field in obj._meta.concrete_fields}


def snapshot():
    settings = list(DeliveryPlatformSetting.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID))
    setting_ids = [row.id for row in settings]
    payload = {
        "settings": [_dump(row) for row in settings],
        "prices": [_dump(row) for row in DeliveryItemPrice.objects.filter(setting_id__in=setting_ids)],
        "revisions": [_dump(row) for row in DeliveryAssumptionRevision.objects.filter(setting_id__in=setting_ids)],
        "statement_ids": list(DeliveryStatement.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID).values_list("id", flat=True)),
        "action_ids": list(DeliveryRecommendationAction.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID).values_list("id", flat=True)),
    }
    with open(SNAP, "wb") as handle:
        pickle.dump(payload, handle)
    print("snapshot")


def apply():
    if not os.path.exists(SNAP):
        snapshot()
    restaurant = Restaurant.objects.get(pk=RESTAURANT_ID)
    now = timezone.now()
    ingredient, _ = Ingredient.objects.get_or_create(
        restaurant=restaurant,
        name="QA Wings Portion",
        defaults={
            "standardized_unit": "each",
            "cost_per_standardized_unit": Decimal("6.72"),
            "is_estimated_cost": False,
            "last_cost_updated_at": now,
            "yield_percent": Decimal("100"),
            "yield_source": "confirmed_100",
            "is_active": True,
        },
    )
    ingredient.standardized_unit = "each"
    ingredient.cost_per_standardized_unit = Decimal("6.72")
    ingredient.is_estimated_cost = False
    ingredient.last_cost_updated_at = now
    ingredient.yield_percent = Decimal("100")
    ingredient.yield_source = "confirmed_100"
    ingredient.is_active = True
    ingredient.save()
    item, _ = MenuItem.objects.get_or_create(
        restaurant=restaurant,
        location_id=LOCATION_ID,
        name="Chicken Wings",
        defaults={"selling_price": Decimal("14.00"), "is_active": True, "packaging_status": "none_required"},
    )
    item.selling_price = Decimal("14.00")
    item.is_active = True
    item.packaging_status = "none_required"
    item.save()
    recipe = item.recipes.filter(is_current=True).first()
    if recipe is None:
        recipe = Recipe.objects.create(menu_item=item, version=1, is_current=True, plate_cost=Decimal("6.72"))
    recipe.plate_cost = Decimal("6.72")
    recipe.is_current = True
    recipe.save()
    recipe.lines.all().delete()
    RecipeLine.objects.create(
        recipe=recipe, ingredient=ingredient, quantity=Decimal("1"), unit="each",
        is_confirmed=True, line_role="ingredient",
    )
    setting = DeliveryPlatformSetting.objects.get(
        restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID, platform_key="doordash"
    )
    setting.fee_rule = {
        "percentage_fees": [{"name": "Commission", "rate": "0.25", "base": "selling_price"}],
        "fixed_fees": [],
    }
    setting.labor_model = "allocated"
    setting.labor_allocated = Decimal("4.48")
    setting.packaging_in_cogs = True
    setting.extra_packaging = Decimal("0")
    setting.promotion_cost = Decimal("0")
    setting.refund_cost = Decimal("0")
    setting.other_variable = Decimal("0")
    setting.fee_confirmed_at = now
    setting.labor_confirmed_at = now
    setting.packaging_confirmed_at = now
    setting.save()
    DeliveryItemPrice.objects.update_or_create(
        setting=setting,
        menu_item=item,
        defaults={"selling_price": Decimal("14.00"), "order_count": Decimal("240"), "price_confirmed_at": now},
    )
    print("applied", item.id)


def restore():
    with open(SNAP, "rb") as handle:
        payload = pickle.load(handle)
    setting_ids = [row["id"] for row in payload["settings"]]
    DeliveryStatement.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID).exclude(id__in=payload["statement_ids"]).delete()
    DeliveryRecommendationAction.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID).exclude(id__in=payload["action_ids"]).delete()
    DeliveryAssumptionRevision.objects.filter(setting_id__in=setting_ids).exclude(id__in=[row["id"] for row in payload["revisions"]]).delete()
    for row in payload["revisions"]:
        DeliveryAssumptionRevision.objects.filter(pk=row["id"]).update(effective_to=row.get("effective_to"))
    for row in payload["settings"]:
        obj = DeliveryPlatformSetting.objects.get(pk=row["id"])
        for key, value in row.items():
            if key != "id":
                setattr(obj, key, value)
        obj.save()
    snapshot_price_ids = [row["id"] for row in payload["prices"]]
    DeliveryItemPrice.objects.filter(setting_id__in=setting_ids).exclude(id__in=snapshot_price_ids).delete()
    for row in payload["prices"]:
        obj = DeliveryItemPrice.objects.filter(pk=row["id"]).first()
        if obj is None:
            continue
        for key, value in row.items():
            if key != "id":
                setattr(obj, key, value)
        obj.save()
    MenuItem.objects.filter(restaurant_id=RESTAURANT_ID, location_id=LOCATION_ID, name="Chicken Wings").delete()
    Ingredient.objects.filter(restaurant_id=RESTAURANT_ID, name="QA Wings Portion").delete()
    print("restored")


if __name__ == "__main__":
    {"snapshot": snapshot, "apply": apply, "restore": restore}[sys.argv[1]]()
