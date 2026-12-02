// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {ImprintSeed} from "./ImprintSeed.sol";

/// The reconstruction procedure, stored as STOP + UTF-8 source.
/// `source()` copies that code. It does not call out.
/// Anyone who has this bytecode and a seed can reconstruct the photograph.
contract ImprintDecoder {
    uint256 internal constant SOURCE_MAX = 24575;

    address public immutable body;
    bytes32 public immutable sourceHash;

    error BadSource();

    constructor(bytes memory src) {
        if (src.length == 0 || src.length > SOURCE_MAX) revert BadSource();
        sourceHash = keccak256(src);
        body = address(new ImprintSeed(src));
    }

    function source() external view returns (string memory out) {
        address chunk = body;
        assembly {
            let size := extcodesize(chunk)
            if lt(size, 2) { revert(0, 0) }
            size := sub(size, 1)
            out := mload(0x40)
            mstore(out, size)
            let dest := add(out, 32)
            extcodecopy(chunk, dest, 1, size)
            mstore(add(dest, size), 0)
            mstore(0x40, add(dest, and(add(size, 31), not(31))))
        }
    }
}
