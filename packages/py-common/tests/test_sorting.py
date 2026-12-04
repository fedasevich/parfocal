from parfocal_common.sorting import (
    FolderGuess,
    FolderRule,
    FoldersFrom,
    drop_root,
    sort_slides,
)


def test_a_folder_below_the_dropped_folder_names_the_folder() -> None:
    sorted_slides = sort_slides(
        ["P07-upload/Liver/A1_HE.svs", "P07-upload/tumor_031.tif"],
        ["P07-upload/Liver/A1_HE.geojson", "P07-upload/results/tumor_031_prob.png"],
    )
    assert sorted_slides == {
        "P07-upload/Liver/A1_HE.svs": FolderGuess("Liver", FolderRule.FOLDER),
        "P07-upload/tumor_031.tif": None,
    }


def test_the_nearest_folder_below_the_root_wins_when_folders_nest() -> None:
    assert sort_slides(["drop/Liver/2026/A1.svs", "drop/Liver/A2.svs", "drop/Kidney/A3.svs"]) == {
        "drop/Liver/2026/A1.svs": FolderGuess("2026", FolderRule.FOLDER),
        "drop/Liver/A2.svs": FolderGuess("Liver", FolderRule.FOLDER),
        "drop/Kidney/A3.svs": FolderGuess("Kidney", FolderRule.FOLDER),
    }


def test_a_flat_drop_of_one_folder_makes_that_folder() -> None:
    assert sort_slides(["Liver/A1_HE.svs", "Liver/A2_HE.svs"], ["Liver/A1_HE.geojson"]) == {
        "Liver/A1_HE.svs": FolderGuess("Liver", FolderRule.FOLDER),
        "Liver/A2_HE.svs": FolderGuess("Liver", FolderRule.FOLDER),
    }


def test_a_flat_drop_inside_other_folders_still_names_only_the_nearest_folder() -> None:
    assert sort_slides(["lab/Liver/A1.svs"]) == {
        "lab/Liver/A1.svs": FolderGuess("Liver", FolderRule.FOLDER)
    }


def test_slides_next_to_folders_in_the_dropped_root_land_in_the_project() -> None:
    assert sort_slides(["drop/loose.svs", "drop/Liver/A1.svs"]) == {
        "drop/loose.svs": None,
        "drop/Liver/A1.svs": FolderGuess("Liver", FolderRule.FOLDER),
    }


def test_files_dropped_without_any_folder_land_in_the_project() -> None:
    assert sort_slides(["S26-04812_A1_HE.svs", "tumor_031.tif"]) == {
        "S26-04812_A1_HE.svs": None,
        "tumor_031.tif": None,
    }


def test_a_case_number_in_a_folder_or_file_name_has_no_meaning() -> None:
    assert sort_slides(["drop/S26-04812/A1.svs", "drop/S26-04813_A2.svs"]) == {
        "drop/S26-04812/A1.svs": FolderGuess("S26-04812", FolderRule.FOLDER),
        "drop/S26-04813_A2.svs": None,
    }


def test_the_loose_mark_and_overlong_folders_are_never_folders() -> None:
    long_folder = "x" * 101
    assert sort_slides(["~/A1.svs", f"{long_folder}/A2.svs", "other/A3.svs"]) == {
        "~/A1.svs": None,
        f"{long_folder}/A2.svs": None,
        "other/A3.svs": FolderGuess("other", FolderRule.FOLDER),
    }


def test_choosing_no_folders_ignores_every_folder_name() -> None:
    assert sort_slides(["a/A1.svs", "b/A2.svs"], folders_from=FoldersFrom.NONE) == {
        "a/A1.svs": None,
        "b/A2.svs": None,
    }


def test_the_drop_root_is_the_folder_every_file_shares() -> None:
    assert drop_root(["a/b/c.svs", "a/b/d/e.svs"]) == ("a", "b")
    assert drop_root(["a\\b\\c.svs", "a/x.svs"]) == ("a",)
    assert drop_root(["c.svs", "a/x.svs"]) == ()
    assert drop_root([]) == ()
