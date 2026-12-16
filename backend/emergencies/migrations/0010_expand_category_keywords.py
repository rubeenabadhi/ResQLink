from django.db import migrations

EXTRA_KEYWORDS = {
    'MEDICAL': [
        'stroke', 'trauma', 'choking', 'difficulty breathing', 'breathing difficulty',
        'shortness of breath', 'allergic', 'dehydration', 'electric shock', 'electrocution',
        'fever', 'pregnant woman', 'elderly sick', 'ശ്വാസം', 'പരിക്ക്', 'ബോധമില്ല',
    ],
    'RESCUE': [
        'elevator', 'lift', 'well', 'stranded', 'swept away', 'mudslide', 'wall collapsed',
        'building collapsed', 'stuck inside', 'trapped inside', 'മണ്ണിടിച്ചിൽ', 'വെള്ളത്തിൽ',
    ],
    'FIRE': [
        'lpg', 'cylinder', 'sparking', 'electrical fire', 'transformer fire', 'wildfire',
        'burning smell', 'തീ', 'ഗ്യാസ്', 'ഷോർട്ട് സർക്യൂട്ട്',
    ],
    'FLOOD': [
        'heavy rain', 'submerged', 'water entering', 'drainage', 'river overflow',
        'flash flood', 'flooded street', 'വെള്ളം', 'മഴ', 'കനത്ത മഴ',
    ],
    'ACCIDENT': [
        'car', 'auto', 'highway', 'power lines down', 'electric pole', 'fallen pole',
        'road block', 'traffic accident', 'റോഡ്', 'മരം വീണു',
    ],
    'FOOD_WATER': [
        'clean water', 'water shortage', 'food packets', 'groceries', 'formula', 'drinking',
        'ഭക്ഷണവും വെള്ളവും', 'കുടിവെള്ളം',
    ],
    'SHELTER_SUPPLIES': [
        'structural damage', 'tarpaulin', 'bedding', 'mosquito', 'first aid kit',
        'torch', 'battery', 'power bank', 'വൈദ്യുതിയില്ല', 'കറന്റ് ഇല്ല',
    ],
}


def expand_keywords(apps, schema_editor):
    Category = apps.get_model('emergencies', 'IncidentCategory')
    for code, extras in EXTRA_KEYWORDS.items():
        cat = Category.objects.filter(code=code).first()
        if not cat:
            continue
        existing = [k.strip() for k in (cat.keywords or '').split(',') if k.strip()]
        seen = {k.lower() for k in existing}
        added = [k for k in extras if k.lower() not in seen]
        if added:
            cat.keywords = ', '.join(existing + added)
            cat.save(update_fields=['keywords'])


class Migration(migrations.Migration):
    dependencies = [('emergencies', '0009_lifecycle_chat_feedback')]
    operations = [migrations.RunPython(expand_keywords, migrations.RunPython.noop)]
