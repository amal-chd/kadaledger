import 'package:flutter/services.dart';

/// Turns digits from Indian and Arabic keyboards (०-९, ০-৯, ௦-௯, ٠-٩ …) into
/// 0-9. Without this, a shopkeeper typing on a Hindi or Tamil keyboard sees
/// their amount or phone number silently dropped, or the server rejects it.
class AsciiDigitsFormatter extends TextInputFormatter {
  const AsciiDigitsFormatter();

  // Code point of "zero" in each script's run of ten digits.
  static const _zeros = [
    0x0660, // Arabic-Indic
    0x06F0, // Extended Arabic-Indic
    0x0966, // Devanagari
    0x09E6, // Bengali
    0x0A66, // Gurmukhi
    0x0AE6, // Gujarati
    0x0B66, // Odia
    0x0BE6, // Tamil
    0x0C66, // Telugu
    0x0CE6, // Kannada
    0x0D66, // Malayalam
    0xFF10, // Full-width
  ];

  static String normalize(String input) {
    final out = StringBuffer();
    for (final rune in input.runes) {
      var mapped = rune;
      for (final zero in _zeros) {
        if (rune >= zero && rune <= zero + 9) {
          mapped = 0x30 + rune - zero;
          break;
        }
      }
      out.writeCharCode(mapped);
    }
    return out.toString();
  }

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final text = normalize(newValue.text);
    // Every mapped digit is one UTF-16 unit before and after, so the selection
    // stays where it was.
    return text == newValue.text ? newValue : newValue.copyWith(text: text);
  }
}

/// Phone numbers: digits from any keyboard, plus the "+", spaces and dashes
/// people paste with a number. Anything else is dropped.
const phoneInputFormatters = <TextInputFormatter>[
  _CleanInput(allowed: r'[0-9+\- ]', maxLength: 18),
];

/// Money and quantities: digits from any keyboard and one decimal point.
/// Grouped thousands may be pasted. Reject signs and ambiguous decimal
/// commas as a whole edit so a negative or fractional amount cannot turn positive.
const amountInputFormatters = <TextInputFormatter>[
  _CleanInput(allowed: r'[0-9.]', oneDecimalPoint: true),
];

/// Digits only (HSN codes and the like), from any keyboard.
const digitInputFormatters = <TextInputFormatter>[
  _CleanInput(allowed: r'[0-9]'),
];

/// Converts keyboard digits, drops characters that aren't allowed and keeps the
/// cursor where the user expects it. While the keyboard is still composing
/// (Hindi, Tamil … keyboards build characters in steps) the text is left alone:
/// changing it mid-composition makes iOS throw the typed text away.
class _CleanInput extends TextInputFormatter {
  const _CleanInput({
    required this.allowed,
    this.maxLength,
    this.oneDecimalPoint = false,
  });
  final String allowed;
  final int? maxLength;
  final bool oneDecimalPoint;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    if (newValue.composing.isValid && !newValue.composing.isCollapsed) {
      return newValue;
    }
    if (oneDecimalPoint) {
      final input = AsciiDigitsFormatter.normalize(newValue.text);
      if (!RegExp(
        r'^(?:[0-9]*|[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,2}(?:,[0-9]{2})+,[0-9]{3})(?:\.[0-9]*)?$',
      ).hasMatch(input)) {
        return oldValue;
      }
    }
    final ok = RegExp(allowed);
    String clean(String s) =>
        AsciiDigitsFormatter.normalize(s).split('').where(ok.hasMatch).join();

    var text = clean(newValue.text);
    if (oneDecimalPoint && '.'.allMatches(text).length > 1) return oldValue;
    if (maxLength != null && text.length > maxLength!) return oldValue;
    if (text == newValue.text) return newValue;

    final sel = newValue.selection;
    int map(int offset) => offset < 0
        ? text.length
        : clean(
            newValue.text.substring(0, offset.clamp(0, newValue.text.length)),
          ).length;
    return TextEditingValue(
      text: text,
      selection: sel.isValid
          ? TextSelection(
              baseOffset: map(sel.baseOffset),
              extentOffset: map(sel.extentOffset),
            )
          : TextSelection.collapsed(offset: text.length),
    );
  }
}
