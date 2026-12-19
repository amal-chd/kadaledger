import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/input_formatters.dart';

TextEditingValue _apply(List<TextInputFormatter> fs, String old, String next) {
  var o = TextEditingValue(text: old);
  var n = TextEditingValue(
    text: next,
    selection: TextSelection.collapsed(offset: next.length),
  );
  for (final f in fs) {
    n = f.formatEditUpdate(o, n);
  }
  return n;
}

void main() {
  test('Indian-script digits become 0-9', () {
    expect(AsciiDigitsFormatter.normalize('९८७६५४३२१०'), '9876543210');
    expect(AsciiDigitsFormatter.normalize('௧௨௩.৫'), '123.5');
    expect(AsciiDigitsFormatter.normalize('abc 12'), 'abc 12');
  });

  test('phone fields keep digits, + and spaces, refuse letters', () {
    expect(_apply(phoneInputFormatters, '', '+91 ९०००').text, '+91 9000');
    expect(_apply(phoneInputFormatters, '900', '900a').text, '900');
  });

  test('amount fields allow one decimal point', () {
    expect(_apply(amountInputFormatters, '', '१२५०.५').text, '1250.5');
    expect(_apply(amountInputFormatters, '12.5', '12.5.').text, '12.5');
    expect(_apply(amountInputFormatters, '12', '12x').text, '12');
  });
}
