// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

/// One photograph's compact seed. Runtime is STOP then the OPIM bytes.
/// Readers copy the code. They do not call this contract.
/// Independent of the OnPlate factory, books, and plates.
contract ImprintSeed {
    /// EIP-170 max code is 24,576 including the STOP byte. Decoder source uses this. Photograph pieces are factory-capped at 18,432.
    uint256 internal constant SEED_MAX = 24575;

    error Empty();
    error TooBig();

    constructor(bytes memory data) {
        uint256 len = data.length;
        if (len == 0) revert Empty();
        if (len > SEED_MAX) revert TooBig();
        assembly {
            let start := add(data, 32)
            mstore8(sub(start, 1), 0x00)
            return(sub(start, 1), add(len, 1))
        }
    }
}
