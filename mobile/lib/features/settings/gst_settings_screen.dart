import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/gst_math.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';

/// Settings › GST details: GSTIN (check digit verified), state, address, invoice prefix, round-off.
class GstSettingsScreen extends ConsumerWidget {
  const GstSettingsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(title: const Text('GST details')),
    body: AsyncBody<GstProfile>(
      value: ref.watch(gstProfileProvider),
      onRetry: () => ref.invalidate(gstProfileProvider),
      data: (g) => _GstForm(initial: g),
    ),
  );
}

class _GstForm extends ConsumerStatefulWidget {
  const _GstForm({required this.initial});
  final GstProfile initial;
  @override
  ConsumerState<_GstForm> createState() => _GstFormState();
}

class _GstFormState extends ConsumerState<_GstForm> {
  late final _gstin = TextEditingController(text: widget.initial.gstin ?? '');
  late final _address = TextEditingController(
    text: widget.initial.address ?? '',
  );
  late final _prefix = TextEditingController(
    text: widget.initial.invoicePrefix,
  );
  late String? _state = widget.initial.stateCode;
  late bool _roundOff = widget.initial.roundOff;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _gstin.dispose();
    _address.dispose();
    _prefix.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final g = _gstin.text.trim().toUpperCase();
    if (g.isNotEmpty && gstinState(g) == null) {
      return setState(
        () => _error = 'GSTIN isn’t valid — check all 15 characters',
      );
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(repositoryProvider).updateGstProfile({
        'gstin': g.isEmpty ? null : g,
        if (g.isEmpty) 'stateCode': _state,
        'address': _address.text.trim(),
        'invoicePrefix': _prefix.text.trim(),
        'invoiceRoundOff': _roundOff,
      });
      ref.invalidate(gstProfileProvider);
      if (!mounted) return;
      Navigator.pop(context);
      showSnack(
        context,
        g.isEmpty
            ? 'Saved'
            : 'GST details saved — new invoices are GST tax invoices',
      );
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final typed = _gstin.text.trim();
    final fromGstin = gstinState(typed);
    final bad = typed.length >= 15 && fromGstin == null;
    return ListView(
      padding: const EdgeInsets.all(Space.l),
      children: [
        Text(
          'With a GSTIN, invoices become GST tax invoices with CGST + SGST (same state) or IGST (other state), and appear in your GSTR-1 summary on the web.',
          style: t.textTheme.bodyMedium?.copyWith(
            color: t.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: Space.l),
        TextField(
          key: const Key('gst.gstin'),
          controller: _gstin,
          maxLength: 15,
          textCapitalization: TextCapitalization.characters,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            labelText: 'GSTIN',
            hintText: 'Leave empty if not registered',
            counterText: '',
            errorText: bad
                ? 'Check digit doesn’t match — please re-check'
                : null,
            suffixIcon: fromGstin != null
                ? Icon(
                    Icons.verified_rounded,
                    color: t.colorScheme.paymentColor,
                  )
                : null,
          ),
        ),
        const SizedBox(height: Space.m),
        DropdownButtonFormField<String>(
          borderRadius: BorderRadius.circular(18),
          key: ValueKey(fromGstin),
          initialValue:
              fromGstin ?? (gstStates.containsKey(_state) ? _state : null),
          isExpanded: true,
          decoration: InputDecoration(
            labelText: 'State',
            helperText: fromGstin != null ? 'Taken from your GSTIN' : null,
            helperMaxLines: 2,
          ),
          items: [
            for (final e in gstStates.entries)
              DropdownMenuItem(
                value: e.key,
                child: Text(
                  '${e.key} · ${e.value}',
                  overflow: TextOverflow.ellipsis,
                ),
              ),
          ],
          onChanged: fromGstin != null
              ? null
              : (v) => setState(() => _state = v),
        ),
        const SizedBox(height: Space.m),
        TextField(
          controller: _address,
          maxLines: 2,
          maxLength: 300,
          decoration: const InputDecoration(
            labelText: 'Business address (printed on invoices)',
            counterText: '',
          ),
        ),
        const SizedBox(height: Space.m),
        TextField(
          controller: _prefix,
          maxLength: 4,
          textCapitalization: TextCapitalization.characters,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            labelText: 'Invoice number prefix',
            counterText: '',
            helperMaxLines: 3,
            helperText:
                'Numbers look like ${_prefix.text.isEmpty ? 'INV' : _prefix.text.toUpperCase()}/26-27/0001 and restart each April',
          ),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Round invoice totals to the rupee'),
          value: _roundOff,
          onChanged: (v) => setState(() => _roundOff = v),
        ),
        if (_error != null)
          Text(_error!, style: TextStyle(color: t.colorScheme.error)),
        const SizedBox(height: Space.l),
        FilledButton(
          key: const Key('gst.save'),
          onPressed: _busy || bad ? null : _save,
          child: _busy
              ? const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.5),
                )
              : const Text('Save GST details'),
        ),
      ],
    );
  }
}
