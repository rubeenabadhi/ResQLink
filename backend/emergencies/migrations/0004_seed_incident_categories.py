from django.db import migrations

# (code, name, description, icon, default_severity, sort_order, keywords, suggested_resources, is_active)
CATEGORIES = [
    ('MEDICAL', 'Medical', 'Trauma, cardiac, critical injury, illness', 'HeartPulse', 'HIGH', 10,
     'injured,injury,bleeding,unconscious,not breathing,chest pain,heart attack,fracture,pregnant,labour,seizure,snake bite,poison,ambulance,hospital,insulin,oxygen,burn,fainted,ആംബുലൻസ്,രക്തം,ബോധം,ആശുപത്രി,വേദന',
     'Medical volunteers,First aid kits,Ambulance', True),
    ('RESCUE', 'Rescue', 'Trapped, high angle, structural collapse', 'LifeBuoy', 'HIGH', 20,
     'trapped,stuck,collapsed,landslide,drowning,missing,rescue,boat,rooftop,debris,buried,കുടുങ്ങി,ഉരുൾപൊട്ടൽ,രക്ഷ,കാണാതായി',
     'Rescue team,Boats and ropes,Medical volunteers', True),
    ('FIRE', 'Fire', 'Fire, smoke, explosion or gas leak', 'Flame', 'CRITICAL', 30,
     'fire,smoke,burning,flames,explosion,gas leak,short circuit,തീപിടിത്തം,പുക',
     'Fire service,Water tanker,Evacuation volunteers', True),
    ('FLOOD', 'Flood', 'Rising water, flooded homes and roads', 'Waves', 'HIGH', 40,
     'flood,flooded,water level,rising water,overflow,dam,inundated,waterlogged,വെള്ളപ്പൊക്കം,വെള്ളം കയറി',
     'Rescue boats,Evacuation volunteers,Dry food and water', True),
    ('ACCIDENT', 'Road Hazard', 'Road accident, blocked road, fallen tree', 'Car', 'HIGH', 50,
     'accident,crash,collision,vehicle,bike,bus,truck,tree fallen,road blocked,skid,hit and run,അപകടം,വാഹനം',
     'Ambulance,Traffic police,First aid kits', True),
    ('FOOD_WATER', 'Food & Water', 'Drinking water, rations, baby food', 'Droplets', 'MEDIUM', 60,
     'food,hungry,starving,drinking water,no water,thirst,ration,milk,baby food,meals,ഭക്ഷണം,കുടിവെള്ളം,വിശക്കുന്നു',
     'Food packets,Drinking water,Distribution volunteers', True),
    ('SHELTER_SUPPLIES', 'Shelter & Supplies', 'Shelter, blankets, power and relief supplies', 'Home', 'MEDIUM', 70,
     'shelter,homeless,house collapsed,blanket,tent,clothes,sanitary,relief camp,power cut,no electricity,stranded,അഭയം,വീട് തകർന്നു,ക്യാമ്പ്',
     'Relief shelter,Blankets,Tents', True),
    ('OTHER', 'Other', 'Anything not listed above', 'AlertTriangle', 'MEDIUM', 900, '',
     'Coordinator review', True),
    # Old code kept so previously submitted reports still show a proper label; hidden from the form.
    ('FLOOD_RESCUE', 'Flood & Rescue (old)', 'Legacy category', 'LifeBuoy', 'HIGH', 990, '', '', False),
]


def seed(apps, schema_editor):
    Category = apps.get_model('emergencies', 'IncidentCategory')
    for code, name, desc, icon, sev, order, kw, res, active in CATEGORIES:
        # get_or_create: running this twice (or an Admin edit) never overwrites existing rows
        Category.objects.get_or_create(code=code, defaults=dict(
            name=name, description=desc, icon=icon, default_severity=sev, sort_order=order,
            keywords=kw, suggested_resources=res, is_active=active))


class Migration(migrations.Migration):
    dependencies = [('emergencies', '0003_incident_categories_and_media')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]