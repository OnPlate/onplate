// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ImprintSeed} from "./ImprintSeed.sol";
import {ImprintDecoder} from "./ImprintDecoder.sol";

/// Optional cheaper photograph path. Does not call, write, or read any OnPlate
/// factory, plate, book, or chunk. Each imprint is a compact OPIM seed in its
/// own STOP+payload contract. Reconstruction uses the published decoder source.
contract ImprintFactory is Ownable {
    uint256 internal constant SEED_MIN = 16;
    /// Four OnPlate-sized pieces. One register stays under the Osaka 16,777,216 gas cap.
    uint256 internal constant SEED_MAX = 73728;
    uint256 internal constant PIECE_MAX = 18432;
    bytes4 internal constant MAGIC = 0x4f50494d; // "OPIM"

    uint256 public imprintCount;
    address public decoder;
    mapping(uint256 => address) public seedAt;
    mapping(uint256 => address[]) internal piecesAt;
    mapping(uint256 => bytes32) public sourceHashAt;
    mapping(uint256 => address) public authorAt;
    mapping(uint256 => string) public nameAt;
    mapping(address => uint256) public idOfSeed;
    mapping(bytes32 => uint256) public idOfWork;

    event ImprintAdded(uint256 indexed id, address indexed seed, address indexed author, bytes32 sourceHash);
    event DecoderSet(address decoder, bytes32 sourceHash);

    error BadSeed();
    error BadName();
    error Missing();
    error SeedTaken();

    constructor() Ownable(msg.sender) {}

    function setDecoder(address decoder_) external onlyOwner {
        decoder = decoder_;
        bytes32 hash;
        if (decoder_ != address(0)) hash = ImprintDecoder(decoder_).sourceHash();
        emit DecoderSet(decoder_, hash);
    }

    function register(string calldata name, bytes32 sourceHash, bytes calldata seed)
        external
        returns (uint256 id, address seedAddr)
    {
        uint256 len = seed.length;
        if (len < SEED_MIN || len > SEED_MAX) revert BadSeed();
        uint8 ver = uint8(seed[4]);
        if (bytes4(seed) != MAGIC || (ver != 0x01 && ver != 0x02)) revert BadSeed();
        if (bytes(name).length == 0 || bytes(name).length > 48) revert BadName();
        bytes32 work = keccak256(seed);
        if (idOfWork[work] != 0) revert SeedTaken();
        id = ++imprintCount;
        idOfWork[work] = id;
        uint256 off;
        while (off < len) {
            uint256 n = len - off;
            if (n > PIECE_MAX) n = PIECE_MAX;
            address piece = address(new ImprintSeed(seed[off:off + n]));
            piecesAt[id].push(piece);
            idOfSeed[piece] = id;
            off += n;
        }
        seedAddr = piecesAt[id][0];
        seedAt[id] = seedAddr;
        sourceHashAt[id] = sourceHash;
        authorAt[id] = msg.sender;
        nameAt[id] = name;
        emit ImprintAdded(id, seedAddr, msg.sender, sourceHash);
    }

    function pieceCount(uint256 id) external view returns (uint256) {
        if (piecesAt[id].length == 0) revert Missing();
        return piecesAt[id].length;
    }

    function pieceAt(uint256 id, uint256 i) external view returns (address) {
        if (i >= piecesAt[id].length) revert Missing();
        return piecesAt[id][i];
    }

    function seedBytes(uint256 id) external view returns (bytes memory out) {
        address[] storage pieces = piecesAt[id];
        uint256 n = pieces.length;
        if (n == 0) revert Missing();
        uint256 i;
        uint256 total;
        uint256[] memory sizes = new uint256[](n);
        for (i = 0; i < n; i++) {
            uint256 size;
            address chunk = pieces[i];
            assembly {
                size := extcodesize(chunk)
            }
            if (size < 2) revert Missing();
            size -= 1;
            sizes[i] = size;
            total += size;
        }
        out = new bytes(total);
        uint256 destOff;
        for (i = 0; i < n; i++) {
            address chunk = pieces[i];
            uint256 size = sizes[i];
            assembly {
                extcodecopy(chunk, add(add(out, 32), destOff), 1, size)
            }
            destOff += size;
        }
    }
}
