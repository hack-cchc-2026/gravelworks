import unittest

from takeoff_arithmetic import calculate


class TakeoffArithmeticTests(unittest.TestCase):
    def test_derived_mass_and_counts(self):
        self.assertAlmostEqual(calculate("volume * density", {"volume": (12, "m³"),
                                                              "density": (75, "kg/m3")}, "kg"), 900)
        self.assertAlmostEqual(calculate("width * depth * floors", {"width": (30, "ml"),
                                                                   "depth": (1050, "cm"),
                                                                   "floors": (3, "un")}, "m²"), 945)

    def test_dimensioned_sum_and_zero(self):
        self.assertEqual(calculate("a - b", {"a": (1, "m"), "b": (1000, "mm")}, "ml"), 0)
        with self.assertRaisesRegex(ValueError, "incompatible units"):
            calculate("a + b", {"a": (1, "m"), "b": (1, "kg")}, "m")
        with self.assertRaisesRegex(ValueError, "do not match"):
            calculate("a", {"a": (1, "m3")}, "m2")

    def test_rejects_unsafe_or_nonfinite(self):
        for formula in ("__import__('os')", "a ** 9", "a.real", "a / 0", "1", "a - 2", "1e200"):
            with self.subTest(formula=formula), self.assertRaises(ValueError):
                calculate(formula, {"a": (1, "1")}, "1")
        for value in (float("inf"), float("nan"), True, -2, 10**500):
            with self.subTest(value_type=type(value)), self.assertRaises(ValueError):
                calculate("a", {"a": (value, "m")}, "m")
