import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_native_contact_picker/flutter_native_contact_picker.dart';

import '../input_formatters.dart';

/// Opens the phone's own contact picker (no contacts permission needed: the
/// app only sees the one contact the user taps) and fills [name] and [phone].
/// [name] is only filled when empty, so an edit never loses what was typed.
Future<void> fillFromContacts(
  BuildContext context, {
  required TextEditingController name,
  required TextEditingController phone,
}) async {
  try {
    final c = await FlutterNativeContactPicker().selectPhoneNumber();
    if (c == null) return; // cancelled
    final number = cleanPickedPhone(
      c.selectedPhoneNumber ?? c.phoneNumbers?.firstOrNull ?? '',
    );
    if (number.isNotEmpty) phone.text = number;
    final full = c.fullName?.trim() ?? '';
    if (full.isNotEmpty && name.text.trim().isEmpty) name.text = full;
  } on PlatformException catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Couldn\'t open contacts')));
    }
  } on MissingPluginException catch (_) {}
}

/// "+91 98765-43210 (mobile)" → "+91 98765-43210": keeps what the phone
/// field accepts, converts Indian-script digits, caps the length.
String cleanPickedPhone(String raw) {
  final s = AsciiDigitsFormatter.normalize(raw)
      // Contacts often separate digits with non-breaking or thin spaces.
      .replaceAll(RegExp(r'\s'), ' ')
      .replaceAll(RegExp(r'[^0-9+\- ]'), '')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  return s.length > 18 ? s.substring(0, 18).trim() : s;
}

/// Trailing icon for a phone field.
class ContactPickButton extends StatelessWidget {
  const ContactPickButton({super.key, required this.name, required this.phone});

  final TextEditingController name;
  final TextEditingController phone;

  @override
  Widget build(BuildContext context) => IconButton(
    key: const Key('contacts.pick'),
    tooltip: 'Choose from contacts',
    icon: const Icon(Icons.contacts_outlined),
    onPressed: () => fillFromContacts(context, name: name, phone: phone),
  );
}
