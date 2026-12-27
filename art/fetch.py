"""Downloads the scanned CC0 textures and props the game is built from into art/library (about 1 GB, never committed).

python art/fetch.py [textures|props|mocap]

Textures and props are from Poly Haven, https://polyhaven.com/license (CC0).
Mocap is 100STYLE (CC BY 4.0, 1.5 GB) and some of the CMU database; the README has the credits they ask for.
"""
import hashlib, json, os, re, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'library')
TEXTURES = '''asphalt_02 asphalt_04 asphalt_06 worn_asphalt clean_asphalt aerial_asphalt_01 concrete_pavement concrete_pavement_02 concrete_floor_worn_001 dirty_concrete
concrete_wall_006 cracked_concrete concrete_layers_02 worn_brick_wall red_brick_03 factory_brick brick_wall_10 painted_worn_brick brown_brick_02 mixed_brick_wall
rusty_painted_metal green_metal_rust metal_plate rusty_metal_02 rusty_metal_03 rust_coarse_01 corrugated_iron_02 painted_metal_shutter blue_metal_plate
denim_fabric denim_fabric_04 fabric_pattern_07 dirty_carpet fabric_leather_02 brown_leather weathered_planks wood_peeling_paint_weathered wood_planks_grey
park_dirt brown_mud_leaves_01 withered_grass leafy_grass forest_leaves_03 dry_decay_leaves bark_brown_02 damaged_plaster worn_plaster_wall tarred_gravel rubber_tiles plywood
pine_bark forest_ground_04 forrest_ground_01 burned_ground_01 rocks_ground_02 river_small_rocks brown_mud
blue_painted_planks green_rough_planks exterior_wall_cladding_03 weathered_peeling_timber corrugated_iron worn_corrugated_iron rusty_corrugated_iron grey_roof_01 painted_brick whitewashed_brick bitumen concrete_wall_003 rough_block_wall
mossy_brick concrete_moss brown_mud_02 slumped_mortar_brick low_tide_rocks worn_mossy_plasterwall mossy_cobblestone
granite_tile granite_tile_03 marble_01 large_sandstone_blocks_01 white_sandstone_bricks_03 concrete_tile_facade rectangular_facade_tiles oriented_strand_board
velour_velvet curly_teddy_natural playground_sand raked_dirt rough_linen old_wooden_floor_01'''.split()
PROPS = '''street_lamp_01 street_lamp_02 fire_hydrant concrete_road_barrier concrete_road_barrier_02 trashbag metal_trash_can cardboard_box_01 exterior_aircon_unit
modular_fire_escape modular_urban_apartments_facade modular_factory_facade modular_chainlink_fence modular_street_seating modular_electric_cables rollershutter_door rollershutter_window_01
rollershutter_window_02 painted_wooden_bench wooden_crate_01 wooden_crate_02 old_military_crate barrel_03 Barrel_01 Barrel_02 old_tyre covered_car water_manhole_cover utility_box_01 utility_box_02
service_pistol bolt_action_rifle_7_62 ammo_box medical_box can_rusted plastic_crate_01 plastic_crate_02 dead_tree_trunk dead_quiver_trunk island_tree_02 tree_small_02 jacaranda_tree
shrub_01 shrub_02 grass_medium_01 weed_plant_02 dry_branches_medium_01 rusted_wheel_rim_01 security_camera_01 modular_industrial_pipes_01 modular_airduct_rectangular_01 modular_metal_gutter
propane_tank portable_generator metal_jerrycan old_gas_mask wooden_military_crate plastic_monobloc_chair_01 korean_public_payphone_01 power_box_01 street_rat cement_bag large_iron_gate
Sofa_01 sofa_02 sofa_03 old_bed_frame painted_wooden_cabinet painted_wooden_cabinet_02 painted_wooden_shelves painted_wooden_table painted_wooden_chair_01 painted_wooden_chair_02 wooden_bookshelf_worn steel_frame_shelves_01 WoodenTable_01 metal_office_desk drawer_cabinet electric_stove Television_01 wooden_ladder hand_truck vintage_suitcase small_lpg_tank tire_pump bark_debris_01 wooden_picnic_table dead_tree_trunk_02
fir_sapling pine_sapling_small fern_02 grass_medium_02 shrub_03 shrub_04 tree_stump_01 tree_stump_02 root_cluster_01 boulder_01 rock_moss_set_01 rock_moss_set_02 namaqualand_boulder_02 namaqualand_boulder_05 nettle_plant
modular_electricity_poles garden_gnome Rockingchair_01 planter_box_01 wooden_bucket_01 ArmChair_01
CashRegister_01 plastic_jerrycan steel_frame_shelves_02
modular_pipes tool_cart ladder_sectioned_01 caged_hanging_light flood_lights industrial_wall_lamp rubber_boots WetFloorSign_01 metal_toolbox crowbar_01 plastic_bottle_gallon rusted_spade_01
outdoor_table_chair_set_01 marble_bust_01 standing_chalkboard_01 CoffeeCart_01
horse_statue_01 rubber_duck_toy carved_wooden_elephant lion_head Megaphone_01 baseball_01 dartboard'''.split()


def get(url, path, md5=None):
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'game-asset-fetch/1.0'}), timeout=120).read()
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise IOError(f'{url} arrived damaged')
    open(path, 'wb').write(data)


def files(name):
    return json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{name}', headers={'User-Agent': 'game-asset-fetch/1.0'}), timeout=60))


def texture(name):
    f = files(name)
    for ours, theirs in (('color', ('Diffuse', 'diff', 'col_01', 'coll1', 'col_1', 'col1')), ('normal', ('nor_gl',)), ('rough', ('Rough',)), ('ao', ('AO',)), ('height', ('Displacement',))):
        kind = next((k for k in theirs if k in f), None) or next((k for k in f if ours == 'color' and k.lower().startswith(('diff', 'col'))), None)
        if kind:
            e = f[kind]['1k']['jpg']
            get(e['url'], os.path.join(LIB, 'textures', name, f'{ours}.jpg'), e['md5'])
        elif ours != 'ao':
            print(name, 'has no', ours, list(f))
    return name


def prop(name):
    f = files(name)
    e = f['gltf']['1k']['gltf']
    folder = os.path.join(LIB, 'props', name)
    get(e['url'], os.path.join(folder, f'{name}.gltf'), e['md5'])
    for path, inc in e['include'].items():
        get(inc['url'], os.path.join(folder, os.path.normpath(path)), inc['md5'])
    # The .gltf leaves out which parts of a leaf picture are see-through.
    clear = next((k for k in ('Alpha', 'twig_alpha') if k in f), None)
    if clear:
        e = f[clear]['1k']['jpg' if 'jpg' in f[clear]['1k'] else 'png']
        get(e['url'], os.path.join(folder, 'alpha' + os.path.splitext(e['url'])[1]), e['md5'])
    return name


def mocap():
    """Only the recordings that tools/moves.mjs cuts from."""
    moves = open(os.path.join(os.path.dirname(LIB), '..', 'tools', 'moves.mjs')).read()
    for f in sorted(set(re.findall(r"'(\d+_\d+)'", moves))):
        get(f'https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/{int(f.split("_")[0]):03d}/{f}.bvh', os.path.join(LIB, 'mocap', 'cmu', f + '.bvh'))
    whole, out = os.path.join(LIB, 'mocap', 'style100.zip'), os.path.join(LIB, 'mocap', 'style100')
    if not os.path.exists(whole):
        os.makedirs(out, exist_ok=True)
        urllib.request.urlretrieve('https://zenodo.org/api/records/8127870/files/100STYLE.zip/content', whole)
    with zipfile.ZipFile(whole) as z:
        for i in z.infolist():
            name = i.filename.split('/')[-1]
            if i.filename.startswith('100STYLE/') and re.fullmatch(r'\w+_(FR|ID)\.bvh', name) and f"'{name.split('_')[0]}" in moves:
                open(os.path.join(out, name), 'wb').write(z.read(i))


def safely(job):
    def run(name):
        try:
            return job(name)
        except Exception as e:
            print('FAILED', name, repr(e)[:200])
    return run


if __name__ == '__main__':
    what = sys.argv[1:] or ['textures', 'props', 'mocap']
    with ThreadPoolExecutor(6) as pool:
        if 'textures' in what:
            print(len([n for n in pool.map(safely(texture), TEXTURES) if n]), 'textures')
        if 'props' in what:
            print(len([n for n in pool.map(safely(prop), PROPS) if n]), 'props')
        if 'mocap' in what:
            mocap()
