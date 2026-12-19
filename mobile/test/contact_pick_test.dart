import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/widgets/contact_pick.dart';

void main() {
  test('picked numbers keep only what the phone field accepts', () {
    expect(cleanPickedPhone('+91 98765-43210'), '+91 98765-43210');
    expect(cleanPickedPhone('(987) 654 3210'), '987 654 3210');
    expect(cleanPickedPhone('+91\u200998765'), '+91 98765');
    expect(cleanPickedPhone('९८७६५४३२१०'), '9876543210');
    expect(cleanPickedPhone('+91 98765 43210'), '+91 98765 43210');
    expect(
      cleanPickedPhone('1234567890123456789012').length,
      lessThanOrEqualTo(18),
    );
  });
}
