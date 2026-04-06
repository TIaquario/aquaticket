# -*- coding: utf-8 -*-

import argparse
import ctypes
import json
import os
import struct
import sys


ENCODING = "utf-8"


class TransactionResult(ctypes.Structure):
    _fields_ = [
        ("rawBuffer", ctypes.ARRAY(ctypes.c_char, 65543)),
        ("message", ctypes.ARRAY(ctypes.c_char, 1024)),
        ("transactionCode", ctypes.ARRAY(ctypes.c_char, 33)),
        ("date", ctypes.ARRAY(ctypes.c_char, 11)),
        ("time", ctypes.ARRAY(ctypes.c_char, 9)),
        ("hostNsu", ctypes.ARRAY(ctypes.c_char, 13)),
        ("cardBrand", ctypes.ARRAY(ctypes.c_char, 31)),
        ("bin", ctypes.ARRAY(ctypes.c_char, 7)),
        ("holder", ctypes.ARRAY(ctypes.c_char, 5)),
        ("userReference", ctypes.ARRAY(ctypes.c_char, 11)),
        ("terminalSerialNumber", ctypes.ARRAY(ctypes.c_char, 66)),
    ]


def cstr(value):
    if value is None:
        return ""
    if isinstance(value, bytes):
        raw = value
    else:
        raw = bytes(value)
    return raw.split(b"\x00", 1)[0].decode(ENCODING, errors="ignore")


def build_result(success, **kwargs):
    payload = {"success": success}
    payload.update(kwargs)
    print(json.dumps(payload, ensure_ascii=False))


def ensure_32bit():
    return struct.calcsize("P") * 8 == 32


def load_libraries(dll_dir):
    pagseguro = ctypes.cdll.LoadLibrary(os.path.join(dll_dir, "PPPagSeguro.dll"))
    ctypes.cdll.LoadLibrary(os.path.join(dll_dir, "BTSerial.dll"))
    ctypes.cdll.LoadLibrary(os.path.join(dll_dir, "PlugPag.dll"))
    return pagseguro


def init_plugpag(lib, app_name, app_version, bluetooth_port):
    lib.SetVersionName(app_name.encode(ENCODING), app_version.encode(ENCODING))
    return lib.InitBTConnection(bluetooth_port.encode(ENCODING))


def extract_transaction(result):
    return {
        "message": cstr(result.message),
        "transactionCode": cstr(result.transactionCode),
        "date": cstr(result.date),
        "time": cstr(result.time),
        "hostNsu": cstr(result.hostNsu),
        "cardBrand": cstr(result.cardBrand),
        "bin": cstr(result.bin),
        "holder": cstr(result.holder),
        "userReference": cstr(result.userReference),
        "terminalSerialNumber": cstr(result.terminalSerialNumber),
        "rawBuffer": cstr(result.rawBuffer),
    }


def do_payment(lib, args):
    method_map = {"credit": 1, "debit": 2, "voucher": 3}
    installment_map = {"avista": 1, "seller": 2}

    if args.method not in method_map:
      raise ValueError(f"Método não suportado: {args.method}")

    if args.installment_type not in installment_map:
      raise ValueError(f"Tipo de parcelamento não suportado: {args.installment_type}")

    result = TransactionResult()
    ret = lib.SimplePaymentTransaction(
        method_map[args.method],
        installment_map[args.installment_type],
        int(args.installments),
        str(args.amount).encode(ENCODING),
        str(args.user_reference).encode(ENCODING),
        ctypes.byref(result),
    )

    return ret, result


def do_cancel(lib):
    result = TransactionResult()
    ret = lib.CancelTransaction(ctypes.byref(result))
    return ret, result


def do_last(lib):
    result = TransactionResult()
    ret = lib.GetLastApprovedTransactionStatus(ctypes.byref(result))
    return ret, result


def do_diagnostics(lib):
    try:
        lib.UnloadDriverConnection()
    except Exception:
        pass
    return 0, None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dll-dir", required=True)
    parser.add_argument("--bluetooth-port", required=True)
    parser.add_argument("--app-name", required=True)
    parser.add_argument("--app-version", required=True)

    subparsers = parser.add_subparsers(dest="command", required=True)

    pay_parser = subparsers.add_parser("pay")
    pay_parser.add_argument("--amount", required=True)
    pay_parser.add_argument("--method", required=True, choices=["credit", "debit", "voucher"])
    pay_parser.add_argument("--installments", default="1")
    pay_parser.add_argument("--installment-type", default="avista", choices=["avista", "seller"])
    pay_parser.add_argument("--user-reference", default="AquaRef")

    subparsers.add_parser("cancel")
    subparsers.add_parser("last")
    subparsers.add_parser("diagnostics")

    args = parser.parse_args()

    diagnostics = {
        "pythonVersion": sys.version,
        "pythonExecutable": sys.executable,
        "pythonBits": struct.calcsize("P") * 8,
        "dllDir": args.dll_dir,
        "bluetoothPort": args.bluetooth_port,
        "dllFiles": {
            "PPPagSeguro.dll": os.path.isfile(os.path.join(args.dll_dir, "PPPagSeguro.dll")),
            "BTSerial.dll": os.path.isfile(os.path.join(args.dll_dir, "BTSerial.dll")),
            "PlugPag.dll": os.path.isfile(os.path.join(args.dll_dir, "PlugPag.dll")),
        },
    }

    if not ensure_32bit():
        build_result(
            False,
            error="O adaptador PlugPag Windows requer Python 32 bits para carregar as DLLs x86 do demo oficial.",
            diagnostics=diagnostics,
        )
        return

    if not os.path.isdir(args.dll_dir):
        build_result(False, error="Diretório das DLLs não encontrado.", diagnostics=diagnostics)
        return

    try:
        lib = load_libraries(args.dll_dir)
        init_code = init_plugpag(lib, args.app_name, args.app_version, args.bluetooth_port)
        diagnostics["initCode"] = int(init_code)

        if args.command == "pay":
            ret, result = do_payment(lib, args)
        elif args.command == "cancel":
            ret, result = do_cancel(lib)
        elif args.command == "diagnostics":
            ret, result = do_diagnostics(lib)
        else:
            ret, result = do_last(lib)

        try:
            lib.UnloadDriverConnection()
        except Exception:
            pass

        transaction = extract_transaction(result)
        build_result(
            True,
            resultCode=int(ret),
            message=transaction.get("message") or "Operação concluída.",
            transaction=transaction,
            diagnostics=diagnostics,
        )
    except Exception as exc:
        build_result(False, error=str(exc), diagnostics=diagnostics)


if __name__ == "__main__":
    main()
