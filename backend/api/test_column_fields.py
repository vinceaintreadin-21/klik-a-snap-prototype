from django.test import SimpleTestCase

from api.utils.column_fields import (
    buildFieldDescriptors,
    formatColumnLabel,
    normalizeColumnKey,
)


class ColumnFieldUtilityTests(SimpleTestCase):
    def test_normalize_matches_case_and_separators(self):
        variants = [' Full Name ', 'full_name', 'FULL-NAME', 'full   name']
        self.assertEqual({normalizeColumnKey(value) for value in variants}, {'full name'})

    def test_humanizes_separators_and_case(self):
        self.assertEqual(formatColumnLabel(' home_address '), 'Home Address')
        self.assertEqual(formatColumnLabel('HOME-ADDRESS'), 'Home Address')
        self.assertEqual(formatColumnLabel('home   address'), 'Home Address')

    def test_only_configured_abbreviations_are_uppercased(self):
        self.assertEqual(formatColumnLabel('lrn'), 'LRN')
        self.assertEqual(formatColumnLabel('student_id'), 'Student ID')
        self.assertEqual(formatColumnLabel('subject id'), 'Subject ID')
        self.assertEqual(formatColumnLabel('employee-id'), 'Employee ID')

    def test_abbreviation_matching_is_token_based(self):
        self.assertEqual(formatColumnLabel('Identity'), 'Identity')
        self.assertEqual(formatColumnLabel('Valid'), 'Valid')
        self.assertEqual(formatColumnLabel('Learning'), 'Learning')

    def test_empty_and_whitespace_headers_are_skipped(self):
        self.assertEqual(buildFieldDescriptors(['', '   ', None]), [])

    def test_duplicate_normalized_headers_keep_unique_source_keys_and_labels(self):
        fields = buildFieldDescriptors(['Home Address', 'home_address', 'HOME-ADDRESS'])
        self.assertEqual(
            fields,
            [
                {'key': 'home_address', 'label': 'Home Address'},
                {'key': 'home_address__column_2', 'label': 'Home Address (2)'},
                {'key': 'home_address__column_3', 'label': 'Home Address (3)'},
            ],
        )

    def test_existing_position_keys_are_preserved(self):
        fields = buildFieldDescriptors(['home_address__column_4'])
        self.assertEqual(fields, [{'key': 'home_address__column_4', 'label': 'Home Address'}])

    def test_unicode_headers_are_normalized_and_formatted(self):
        self.assertEqual(normalizeColumnKey('  ÉTUDIANT-Name  '), 'étudiant name')
        self.assertEqual(formatColumnLabel('étudiant_name'), 'Étudiant Name')
